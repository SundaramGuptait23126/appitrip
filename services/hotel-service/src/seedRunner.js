import { isCloudinaryConfigured, uploadImageToCdn } from '../../shared/cloudinaryCdn.js';
import { bumpCacheVersionWhenReady } from '../../shared/redisCipher.js';
import { ensureHotelSchema, getPool } from './db.js';

/** Resolve primary admin user id for seeded hotel ownership. */
async function resolveAdminId(db) {
  try {
    const [admins] = await db.execute(
      "SELECT id FROM auth_db.users WHERE role = 'admin' ORDER BY id ASC LIMIT 1"
    );
    return admins.length > 0 ? admins[0].id : 1;
  } catch {
    return 1;
  }
}

/**
 * Mirror hotel images to Cloudinary CDN and upsert hotel details into MySQL hotel_db.
 * Clears encrypted Redis catalog cache after completion.
 */
export async function seedHotels({ hotels, tag = 'seed-hotels' }) {
  await ensureHotelSchema();
  const db = getPool();
  const adminId = await resolveAdminId(db);

  const useCdn = isCloudinaryConfigured();
  const cdnUrlCache = new Map();
  const fallbackPool = { covers: [], rooms: [] };
  let cdnUploadedCount = 0;

  async function mirrorToCdn(url, folder, kind, idx) {
    if (!useCdn || !url) return url;
    const cacheKey = `${folder}:${url}`;
    if (cdnUrlCache.has(cacheKey)) return cdnUrlCache.get(cacheKey);

    try {
      const cdnUrl = await uploadImageToCdn(url, folder);
      cdnUrlCache.set(cacheKey, cdnUrl);
      fallbackPool[kind].push(cdnUrl);
      cdnUploadedCount += 1;
      // Gentle spacing to avoid upstream rate limits when mirroring batches
      await new Promise((resolve) => setTimeout(resolve, 150));
      return cdnUrl;
    } catch (err) {
      console.warn(`[${tag}] skipped broken/throttled source (${url.slice(0, 56)}): ${err.message}`);
      const pool = fallbackPool[kind];
      return pool.length > 0 ? pool[idx % pool.length] : url;
    }
  }

  let inserted = 0;
  let updated = 0;

  for (let i = 0; i < hotels.length; i += 1) {
    const h = hotels[i];
    const hotelPhoto = await mirrorToCdn(h.cover_photo, 'appitrip/hotels/covers', 'covers', i);
    const roomPhotos = await Promise.all(
      (h.room_photos || []).map((img, rIdx) => mirrorToCdn(img, 'appitrip/hotels/rooms', 'rooms', i + rIdx))
    );

    const [existing] = await db.execute('SELECT id FROM hotels WHERE name = ? LIMIT 1', [h.name]);
    if (existing.length === 0) {
      await db.execute(
        `INSERT INTO hotels
          (name, address, description, hotel_photo, room_photos, price, checkin_time, checkout_time, stock, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          h.name,
          h.address,
          h.description,
          hotelPhoto,
          JSON.stringify(roomPhotos),
          h.price,
          h.checkin_time,
          h.checkout_time,
          h.stock,
          adminId
        ]
      );
      inserted += 1;
    } else {
      await db.execute(
        `UPDATE hotels
         SET address = ?, description = ?, hotel_photo = ?, room_photos = ?, price = ?, checkin_time = ?, checkout_time = ?, stock = ?
         WHERE id = ?`,
        [
          h.address,
          h.description,
          hotelPhoto,
          JSON.stringify(roomPhotos),
          h.price,
          h.checkin_time,
          h.checkout_time,
          h.stock,
          existing[0].id
        ]
      );
      updated += 1;
    }
  }

  await bumpCacheVersionWhenReady('hotels');
  console.log(
    `[${tag}] Done! Inserted ${inserted}, updated ${updated} hotels (${cdnUploadedCount} unique images uploaded to Cloudinary CDN).`
  );
  await db.end();
}
