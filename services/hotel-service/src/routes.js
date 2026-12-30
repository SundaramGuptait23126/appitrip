import { Router } from 'express';
import { uploadHotelMediaToCdn } from '../../shared/cloudinaryCdn.js';
import { KAFKA_TOPICS, publishKafkaEvent } from '../../shared/kafkaClient.js';
import { buildPaginationMeta, parsePagination } from '../../shared/pagination.js';
import {
  bumpCacheVersion,
  delEncryptedCache,
  getEncryptedCache,
  getVersionedEncryptedCache,
  setEncryptedCache,
  setVersionedEncryptedCache
} from '../../shared/redisCipher.js';
import { getPool } from './db.js';

const router = Router();

const LIST_CACHE_TTL_SECONDS = 300;
const DETAIL_CACHE_TTL_SECONDS = 300;

const FT_STOPWORDS = new Set([
  'about', 'are', 'com', 'for', 'from', 'how', 'that', 'the',
  'this', 'was', 'what', 'when', 'where', 'who', 'will', 'with', 'und', 'www'
]);

const LIST_COLUMNS = `
  id,
  name,
  address,
  LEFT(IFNULL(description, ''), 140) AS description,
  hotel_photo,
  price,
  checkin_time,
  checkout_time,
  stock,
  avg_rating,
  review_count,
  CASE WHEN JSON_VALID(room_photos) THEN JSON_LENGTH(room_photos) ELSE 0 END AS room_photo_count
`.trim();

const SELECT_COLUMNS =
  'id, name, address, description, hotel_photo, room_photos, price, checkin_time, checkout_time, stock, avg_rating, review_count, created_by, created_at, updated_at';

function toCardThumbUrl(url) {
  if (typeof url !== 'string') return url;
  if (url.includes('/image/upload/f_auto,q_auto/')) {
    return url.replace('/image/upload/f_auto,q_auto/', '/image/upload/w_720,c_limit,f_auto,q_auto/');
  }
  return url;
}

function formatHotelListRow(row) {
  return {
    id: row.id,
    name: row.name,
    address: row.address,
    description: row.description || '',
    hotel_photo: toCardThumbUrl(row.hotel_photo),
    price: Number(row.price),
    checkin_time: row.checkin_time,
    checkout_time: row.checkout_time,
    stock: Number(row.stock),
    avg_rating: Number(row.avg_rating || 0),
    review_count: Number(row.review_count || 0),
    room_photo_count: Number(row.room_photo_count || 0)
  };
}

function normalizePriceBucket(raw) {
  const bucket = String(raw || 'all').trim().toLowerCase();
  if (bucket === 'budget' || bucket === 'mid' || bucket === 'luxury') return bucket;
  return 'all';
}

function buildHotelWhereClause(searchRaw, priceBucket) {
  const conditions = [];
  const params = [];

  if (priceBucket === 'budget') {
    conditions.push('price <= 2500');
  } else if (priceBucket === 'mid') {
    conditions.push('price > 2500 AND price <= 6000');
  } else if (priceBucket === 'luxury') {
    conditions.push('price > 6000');
  }

  const searchTerm = String(searchRaw || '').trim().split(',')[0].trim();
  const normalizedTerm = searchTerm.toLowerCase() === 'all' ? '' : searchTerm;

  if (normalizedTerm) {
    const words = normalizedTerm.toLowerCase().match(/[a-z0-9]{1,30}/g) || [];
    const ftTokens = words.filter((w) => w.length >= 3 && !FT_STOPWORDS.has(w));
    if (ftTokens.length > 0) {
      conditions.push('MATCH(name, address, description) AGAINST(? IN BOOLEAN MODE)');
      params.push(ftTokens.map((t) => `+${t}*`).join(' '));
    } else {
      const likeTerm = `%${normalizedTerm.slice(0, 80)}%`;
      conditions.push('(name LIKE ? OR address LIKE ?)');
      params.push(likeTerm, likeTerm);
    }
  }

  return {
    whereClause: conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '',
    params,
    searchKey: normalizedTerm ? normalizedTerm.toLowerCase() : 'all'
  };
}

/** Query paginated lean hotel cards using MySQL indexes, parallel Promise.all, and encrypted Redis cache. */
export async function fetchPaginatedHotels({ page = 1, limit = 12, search = '', price = 'all' } = {}) {
  const cleanPrice = normalizePriceBucket(price);
  const { whereClause, params, searchKey } = buildHotelWhereClause(search, cleanPrice);
  const offset = (page - 1) * limit;

  const logicalKey = `p${page}:l${limit}:s${searchKey}:pr${cleanPrice}`;
  const cached = await getVersionedEncryptedCache('hotels', logicalKey, LIST_CACHE_TTL_SECONDS);
  if (cached.hit && cached.data && Array.isArray(cached.data.hotels)) {
    return cached.data;
  }

  const pool = getPool();
  const [dataResult, countResult] = await Promise.all([
    pool.query(
      `SELECT ${LIST_COLUMNS} FROM hotels ${whereClause} ORDER BY id DESC LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    ),
    pool.query(`SELECT COUNT(*) AS total FROM hotels ${whereClause}`, params)
  ]);

  const [rows] = dataResult;
  const total = Number(countResult[0]?.[0]?.total || 0);
  const payload = {
    hotels: rows.map(formatHotelListRow),
    pagination: buildPaginationMeta(page, limit, total)
  };
  setVersionedEncryptedCache('hotels', logicalKey, payload, LIST_CACHE_TTL_SECONDS, cached.version).catch(
    () => {}
  );
  return payload;
}

/** Pre-warm default hotel catalog page into encrypted Redis/Valkey at startup. */
export async function warmHotelListCache() {
  try {
    await fetchPaginatedHotels({ page: 1, limit: 12, search: '', price: 'all' });
  } catch (err) {
    console.warn('[hotel-service] initial cache warm skipped:', err.message);
  }
}

function getUserContext(req) {
  const userId = Number(req.get('x-user-id'));
  const role = req.get('x-user-role') || 'user';
  return { userId, role };
}

function isSafeImageRef(value) {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  return (
    trimmed.startsWith('data:image/') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://')
  );
}

function formatHotelRow(row) {
  let roomPhotos = [];
  if (Array.isArray(row.room_photos)) {
    roomPhotos = row.room_photos;
  } else if (typeof row.room_photos === 'string' && row.room_photos.trim()) {
    try {
      const parsed = JSON.parse(row.room_photos);
      if (Array.isArray(parsed)) roomPhotos = parsed;
    } catch {
      roomPhotos = [];
    }
  }
  return {
    ...row,
    room_photos: roomPhotos
  };
}

function parseHotelPayload(body) {
  const {
    name,
    address = '',
    description = '',
    hotel_photo = '',
    room_photos = [],
    price,
    checkin_time = '14:00',
    checkout_time = '11:00',
    stock = 10
  } = body || {};

  if (!name || String(name).trim().length < 2 || String(name).trim().length > 150) {
    return { error: 'Hotel name must be between 2 and 150 characters' };
  }
  const cleanAddress = String(address || '').trim();
  if (cleanAddress.length < 3 || cleanAddress.length > 255) {
    return { error: 'Hotel address must be between 3 and 255 characters' };
  }
  const numPrice = Number(price);
  if (!Number.isFinite(numPrice) || numPrice < 0) {
    return { error: 'Price must be a valid non-negative number' };
  }
  const numStock = Number(stock === '' ? 10 : stock);
  if (!Number.isInteger(numStock) || numStock < 0) {
    return { error: 'Available rooms must be a non-negative integer' };
  }

  const timePattern = /^([01]\d|2[0-3]):[0-5]\d$/;
  if (!timePattern.test(String(checkin_time).trim())) {
    return { error: 'Invalid check-in time format (expected HH:MM)' };
  }
  if (!timePattern.test(String(checkout_time).trim())) {
    return { error: 'Invalid check-out time format (expected HH:MM)' };
  }

  const cleanHotelPhoto = hotel_photo ? String(hotel_photo).trim() : null;
  if (cleanHotelPhoto && !isSafeImageRef(cleanHotelPhoto)) {
    return { error: 'Hotel photo must be a valid image upload or http(s) URL' };
  }

  if (!Array.isArray(room_photos) || room_photos.length > 8) {
    return { error: 'Room photos must be an array of at most 8 images' };
  }
  const cleanRoomPhotos = [];
  for (const img of room_photos) {
    if (!img) continue;
    if (!isSafeImageRef(img)) {
      return { error: 'Each room photo must be a valid image upload or http(s) URL' };
    }
    cleanRoomPhotos.push(String(img).trim());
  }

  return {
    value: {
      name: String(name).trim(),
      address: cleanAddress,
      description: String(description || '').trim(),
      hotel_photo: cleanHotelPhoto,
      room_photos: cleanRoomPhotos,
      price: Number(numPrice.toFixed(2)),
      checkin_time: String(checkin_time).trim(),
      checkout_time: String(checkout_time).trim(),
      stock: numStock
    }
  };
}

router.get('/', async (req, res) => {
  try {
    const { page, limit } = parsePagination(req.query, { defaultLimit: 12, maxLimit: 50 });
    const payload = await fetchPaginatedHotels({
      page,
      limit,
      search: req.query?.search,
      price: req.query?.price
    });
    return res.json(payload);
  } catch (err) {
    console.error('[hotel-service] list error:', err);
    return res.status(500).json({ error: 'Failed to load hotels' });
  }
});

router.get('/:id', async (req, res) => {
  try {
    const hotelId = Number(req.params.id);
    if (!Number.isInteger(hotelId) || hotelId <= 0) {
      return res.status(400).json({ error: 'Invalid hotel ID' });
    }
    const cacheKey = `hotels:item:${hotelId}`;
    const cached = await getEncryptedCache(cacheKey, DETAIL_CACHE_TTL_SECONDS);
    if (cached) {
      return res.json({ hotel: formatHotelRow(cached) });
    }

    const pool = getPool();
    const [rows] = await pool.execute(
      `SELECT ${SELECT_COLUMNS} FROM hotels WHERE id = ? LIMIT 1`,
      [hotelId]
    );
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Hotel not found' });
    }
    const formatted = formatHotelRow(rows[0]);
    await setEncryptedCache(cacheKey, formatted, DETAIL_CACHE_TTL_SECONDS);
    return res.json({ hotel: formatted });
  } catch (err) {
    console.error('[hotel-service] get error:', err);
    return res.status(500).json({ error: 'Failed to load hotel' });
  }
});

router.post('/', async (req, res) => {
  try {
    const { userId, role } = getUserContext(req);
    if (!Number.isInteger(userId) || userId <= 0) {
      return res.status(401).json({ error: 'Unauthorized' });
    }
    if (role !== 'admin') {
      return res.status(403).json({ error: 'Admin access required to register hotels' });
    }

    const parsed = parseHotelPayload(req.body);
    if (parsed.error) {
      return res.status(400).json({ error: parsed.error });
    }

    const v = await uploadHotelMediaToCdn(parsed.value);
    const pool = getPool();
    const [result] = await pool.execute(
      `INSERT INTO hotels
        (name, address, description, hotel_photo, room_photos, price, checkin_time, checkout_time, stock, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        v.name,
        v.address,
        v.description,
        v.hotel_photo,
        JSON.stringify(v.room_photos),
        v.price,
        v.checkin_time,
        v.checkout_time,
        v.stock,
        userId
      ]
    );

    const [rows] = await pool.execute(
      `SELECT ${SELECT_COLUMNS} FROM hotels WHERE id = ? LIMIT 1`,
      [result.insertId]
    );
    const hotel = formatHotelRow(rows[0]);
    await bumpCacheVersion('hotels');
    publishKafkaEvent({
      clientId: 'hotel-service',
      topic: KAFKA_TOPICS.HOTEL,
      key: String(hotel.id),
      eventType: 'HOTEL_UPSERTED',
      data: { hotelId: hotel.id, name: hotel.name, price: hotel.price, stock: hotel.stock }
    }).catch(() => {});
    return res.status(201).json({ hotel });
  } catch (err) {
    console.error('[hotel-service] create error:', err);
    return res.status(500).json({ error: 'Failed to register hotel' });
  }
});

router.put('/:id', async (req, res) => {
  try {
    const { role } = getUserContext(req);
    if (role !== 'admin') {
      return res.status(403).json({ error: 'Admin access required to update hotels' });
    }

    const hotelId = Number(req.params.id);
    if (!Number.isInteger(hotelId) || hotelId <= 0) {
      return res.status(400).json({ error: 'Invalid hotel ID' });
    }

    const pool = getPool();
    const [existing] = await pool.execute('SELECT id FROM hotels WHERE id = ? LIMIT 1', [hotelId]);
    if (existing.length === 0) {
      return res.status(404).json({ error: 'Hotel not found' });
    }

    const parsed = parseHotelPayload(req.body);
    if (parsed.error) {
      return res.status(400).json({ error: parsed.error });
    }

    const v = await uploadHotelMediaToCdn(parsed.value);
    await pool.execute(
      `UPDATE hotels
       SET name = ?, address = ?, description = ?, hotel_photo = ?, room_photos = ?, price = ?, checkin_time = ?, checkout_time = ?, stock = ?
       WHERE id = ?`,
      [
        v.name,
        v.address,
        v.description,
        v.hotel_photo,
        JSON.stringify(v.room_photos),
        v.price,
        v.checkin_time,
        v.checkout_time,
        v.stock,
        hotelId
      ]
    );

    const [rows] = await pool.execute(
      `SELECT ${SELECT_COLUMNS} FROM hotels WHERE id = ? LIMIT 1`,
      [hotelId]
    );
    const hotel = formatHotelRow(rows[0]);
    await Promise.all([
      bumpCacheVersion('hotels'),
      delEncryptedCache(`hotels:item:${hotelId}`)
    ]);
    publishKafkaEvent({
      clientId: 'hotel-service',
      topic: KAFKA_TOPICS.HOTEL,
      key: String(hotelId),
      eventType: 'HOTEL_UPSERTED',
      data: { hotelId, name: hotel.name, price: hotel.price, stock: hotel.stock }
    }).catch(() => {});
    return res.json({ hotel });
  } catch (err) {
    console.error('[hotel-service] update error:', err);
    return res.status(500).json({ error: 'Failed to update hotel' });
  }
});

router.delete('/:id', async (req, res) => {
  try {
    const { role } = getUserContext(req);
    if (role !== 'admin') {
      return res.status(403).json({ error: 'Admin access required to delete hotels' });
    }

    const hotelId = Number(req.params.id);
    if (!Number.isInteger(hotelId) || hotelId <= 0) {
      return res.status(400).json({ error: 'Invalid hotel ID' });
    }

    const pool = getPool();
    const [existing] = await pool.execute('SELECT id FROM hotels WHERE id = ? LIMIT 1', [hotelId]);
    if (existing.length === 0) {
      return res.status(404).json({ error: 'Hotel not found' });
    }

    await pool.execute('DELETE FROM hotels WHERE id = ?', [hotelId]);
    await Promise.all([
      bumpCacheVersion('hotels'),
      delEncryptedCache(`hotels:item:${hotelId}`)
    ]);
    publishKafkaEvent({
      clientId: 'hotel-service',
      topic: KAFKA_TOPICS.HOTEL,
      key: String(hotelId),
      eventType: 'HOTEL_DELETED',
      data: { hotelId }
    }).catch(() => {});
    return res.json({ deletedId: hotelId });
  } catch (err) {
    console.error('[hotel-service] delete error:', err);
    return res.status(500).json({ error: 'Failed to delete hotel' });
  }
});

export default router;
