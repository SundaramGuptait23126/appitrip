import { Router } from 'express';
import { uploadHotelMediaToCdn } from '../../shared/cloudinaryCdn.js';
import {
  delEncryptedCache,
  getEncryptedCache,
  setEncryptedCache
} from '../../shared/redisCipher.js';
import { getPool } from './db.js';

const router = Router();

const SELECT_COLUMNS =
  'id, name, address, description, hotel_photo, room_photos, price, checkin_time, checkout_time, stock, created_by, created_at, updated_at';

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

router.get('/', async (_req, res) => {
  try {
    const cached = await getEncryptedCache('hotels:all', 60);
    if (cached) {
      return res.json({ hotels: cached.map(formatHotelRow) });
    }

    const pool = getPool();
    const [rows] = await pool.execute(`SELECT ${SELECT_COLUMNS} FROM hotels ORDER BY id DESC`);
    const formatted = rows.map(formatHotelRow);
    await setEncryptedCache('hotels:all', formatted, 60);
    return res.json({ hotels: formatted });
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
    const cached = await getEncryptedCache(cacheKey, 60);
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
    await setEncryptedCache(cacheKey, formatted, 60);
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
    await delEncryptedCache('hotels:all');
    return res.status(201).json({ hotel: formatHotelRow(rows[0]) });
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
    await delEncryptedCache('hotels:all', `hotels:item:${hotelId}`);
    return res.json({ hotel: formatHotelRow(rows[0]) });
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
    await delEncryptedCache('hotels:all', `hotels:item:${hotelId}`);
    return res.json({ deletedId: hotelId });
  } catch (err) {
    console.error('[hotel-service] delete error:', err);
    return res.status(500).json({ error: 'Failed to delete hotel' });
  }
});

export default router;
