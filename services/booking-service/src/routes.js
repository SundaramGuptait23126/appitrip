import crypto from 'node:crypto';
import { Router } from 'express';
import { buildPaginationMeta, parsePagination } from '../../shared/pagination.js';
import { isKafkaConfigured, KAFKA_TOPICS } from '../../shared/kafkaClient.js';
import {
  bumpCacheVersion,
  delEncryptedCache,
  getVersionedEncryptedCache,
  setVersionedEncryptedCache
} from '../../shared/redisCipher.js';
import { dispatchBookingConfirmation } from './bookingMailer.js';
import { ensureBookingSchema, getPool } from './db.js';
import { flushPendingOutbox } from './outboxWorker.js';

const router = Router();

const COUPON_DISCOUNTS = {
  APPISMARTSAVING: { flat: 448 },
  APPIBAJAJEMI: { flat: 226 },
  APPIDEAL: { flat: 286 },
  APPICBIPLAT: { flat: 226 },
  APPICBISEL: { flat: 283 },
  APPITRIP: { pct: 0.12 },
  APPITRIP10: { pct: 0.1 }
};

function getAuthenticatedUserId(req) {
  const userId = Number(req.get('x-user-id'));
  return Number.isInteger(userId) && userId > 0 ? userId : null;
}

function computeNights(checkIn, checkOut) {
  const start = new Date(`${checkIn}T00:00:00Z`);
  const end = new Date(`${checkOut}T00:00:00Z`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return 1;
  const diff = Math.round((end.getTime() - start.getTime()) / (24 * 60 * 60 * 1000));
  return diff >= 1 && diff <= 60 ? diff : 1;
}

function formatBookingRow(row) {
  const { total_count: _ignoredCount, ...rest } = row;
  return {
    ...rest,
    total_amount: Number(rest.total_amount)
  };
}

function validateBookingRequest(body) {
  const {
    hotel_id,
    room_type = 'DELUXE DOUBLE AC ROOM',
    check_in,
    check_out,
    rooms = 1,
    adults = 2,
    guest_title = 'Mr',
    guest_first_name,
    guest_last_name,
    guest_email,
    guest_phone,
    coupon_code = '',
    trip_secure = false,
    payment_mode = 'pay_now'
  } = body || {};

  const hotelId = Number(hotel_id);
  if (!Number.isInteger(hotelId) || hotelId <= 0) {
    return { error: 'Valid hotel_id is required' };
  }
  if (!guest_first_name || !guest_last_name || !guest_email || !guest_phone) {
    return { error: 'Guest name, email, and mobile number are required' };
  }

  const cleanEmail = String(guest_email).trim().slice(0, 191);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return { error: 'Please enter a valid guest email address' };
  }

  const cleanPhone = String(guest_phone).trim();
  if (!/^[0-9+\-\s]{7,20}$/.test(cleanPhone)) {
    return { error: 'Please enter a valid mobile number' };
  }

  return {
    value: {
      hotelId,
      roomType: String(room_type || 'DELUXE DOUBLE AC ROOM').slice(0, 100),
      checkIn: String(check_in || '').slice(0, 20),
      checkOut: String(check_out || '').slice(0, 20),
      numRooms: Math.max(1, Math.min(4, Number(rooms) || 1)),
      numAdults: Math.max(1, Math.min(12, Number(adults) || 2)),
      guestTitle: String(guest_title || 'Mr').slice(0, 10),
      guestFirstName: String(guest_first_name).trim().slice(0, 80),
      guestLastName: String(guest_last_name).trim().slice(0, 80),
      guestEmail: cleanEmail,
      guestPhone: cleanPhone,
      cleanCoupon: String(coupon_code || '').trim().toUpperCase().slice(0, 40),
      tripSecure: Boolean(trip_secure),
      paymentMode: payment_mode === 'pay_later' ? 'pay_later' : 'pay_now'
    }
  };
}

function calculateBookingAmount(hotelPrice, input) {
  const nights = computeNights(input.checkIn, input.checkOut);
  const basePrice = Number(hotelPrice) * nights * input.numRooms;
  const taxes = Math.round(basePrice * 0.18);
  const secureFee = input.tripSecure ? 59 * input.numAdults * nights : 0;

  const couponRule = COUPON_DISCOUNTS[input.cleanCoupon];
  let discount = 0;
  if (couponRule?.flat) {
    discount = Math.min(couponRule.flat, Math.floor(basePrice * 0.5));
  } else if (couponRule?.pct) {
    discount = Math.round(basePrice * couponRule.pct);
  }

  const payLaterFee = input.paymentMode === 'pay_later' ? 23 : 0;
  const totalAmount = Math.max(
    1,
    Number((basePrice + taxes + secureFee + payLaterFee - discount).toFixed(2))
  );

  return { nights, totalAmount };
}

/** Lookup authoritative hotel pricing and metadata from hotel-service over internal channel. */
async function fetchHotelSnapshot(hotelId) {
  const baseUrl = (process.env.HOTEL_SERVICE_URL || 'http://127.0.0.1:4003').replace(/\/$/, '');
  const resp = await fetch(`${baseUrl}/hotels/${encodeURIComponent(hotelId)}`, {
    method: 'GET',
    headers: {
      'x-internal-secret': process.env.INTERNAL_SERVICE_SECRET || ''
    },
    signal: AbortSignal.timeout(8_000)
  });

  if (resp.status === 404) {
    return null;
  }
  if (!resp.ok) {
    throw new Error(`hotel-service lookup failed (${resp.status})`);
  }

  const data = await resp.json();
  return data?.hotel || null;
}

router.get('/', async (req, res) => {
  try {
    const userId = getAuthenticatedUserId(req);
    if (!userId) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const { page, limit, offset } = parsePagination(req.query, { defaultLimit: 10, maxLimit: 50 });
    const bookingNs = `bookings:${userId}`;
    const logicalKey = `p${page}:l${limit}`;
    const cached = await getVersionedEncryptedCache(bookingNs, logicalKey, 120);
    if (cached.hit && cached.data && Array.isArray(cached.data.bookings)) {
      return res.json(cached.data);
    }

    await ensureBookingSchema();
    const pool = getPool();
    const { rows } = await pool.query(
      `SELECT id, booking_ref, hotel_id, user_id, hotel_name, hotel_address,
              hotel_photo, checkin_time, checkout_time, room_type,
              check_in, check_out, nights, rooms, adults,
              guest_title, guest_first_name, guest_last_name,
              guest_email, guest_phone, coupon_code, trip_secure,
              payment_mode, total_amount, status, created_at,
              COUNT(*) OVER() AS total_count
       FROM bookings
       WHERE user_id = $1
       ORDER BY id DESC
       LIMIT $2 OFFSET $3`,
      [userId, limit, offset]
    );

    let total = rows.length > 0 ? Number(rows[0].total_count || 0) : 0;
    if (rows.length === 0 && page > 1) {
      const countRes = await pool.query(
        'SELECT COUNT(*) AS total FROM bookings WHERE user_id = $1',
        [userId]
      );
      total = Number(countRes.rows[0]?.total || 0);
    }

    const payload = {
      bookings: rows.map(formatBookingRow),
      pagination: buildPaginationMeta(page, limit, total)
    };
    setVersionedEncryptedCache(bookingNs, logicalKey, payload, 120, cached.version).catch(() => {});
    return res.json(payload);
  } catch (err) {
    console.error('[booking-service] list bookings error:', err.message);
    return res.status(500).json({ error: 'Failed to load bookings' });
  }
});

router.get('/eligibility/:hotelId', async (req, res) => {
  try {
    const userId = getAuthenticatedUserId(req);
    if (!userId) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const hotelId = Number(req.params.hotelId);
    if (!Number.isInteger(hotelId) || hotelId <= 0) {
      return res.status(400).json({ error: 'Invalid hotel ID' });
    }

    const bookingNs = `bookings:${userId}`;
    const logicalKey = `elig:h${hotelId}`;
    const cached = await getVersionedEncryptedCache(bookingNs, logicalKey, 120);
    if (cached.hit && cached.data && typeof cached.data.eligible === 'boolean') {
      return res.json(cached.data);
    }

    await ensureBookingSchema();
    const pool = getPool();
    const { rows } = await pool.query(
      `SELECT 1
       FROM bookings
       WHERE user_id = $1
         AND hotel_id = $2
         AND status IN ('confirmed', 'completed')
       LIMIT 1`,
      [userId, hotelId]
    );

    const payload = { eligible: rows.length > 0 };
    setVersionedEncryptedCache(bookingNs, logicalKey, payload, 120, cached.version).catch(() => {});
    return res.json(payload);
  } catch (err) {
    console.error('[booking-service] eligibility error:', err.message);
    return res.status(500).json({ error: 'Failed to verify booking eligibility' });
  }
});

router.post('/', async (req, res) => {
  try {
    const userId = getAuthenticatedUserId(req);
    if (!userId) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const parsed = validateBookingRequest(req.body);
    if (parsed.error) {
      return res.status(400).json({ error: parsed.error });
    }
    const input = parsed.value;

    const hotel = await fetchHotelSnapshot(input.hotelId);
    if (!hotel) {
      return res.status(404).json({ error: 'Hotel not found' });
    }

    await ensureBookingSchema();
    const { nights, totalAmount } = calculateBookingAmount(hotel.price, input);
    const bookingRef = `AT-${new Date().getFullYear()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

    const pool = getPool();
    const client = await pool.connect();
    let insertedRow;
    const eventId = crypto.randomUUID();
    const accountEmail = req.get('x-user-email') || '';
    const useKafka = isKafkaConfigured();

    try {
      await client.query('BEGIN');
      const { rows } = await client.query(
        `INSERT INTO bookings
          (booking_ref, hotel_id, user_id, hotel_name, hotel_address, hotel_photo,
           checkin_time, checkout_time, room_type, check_in, check_out, nights,
           rooms, adults, guest_title, guest_first_name, guest_last_name,
           guest_email, guest_phone, coupon_code, trip_secure, payment_mode,
           total_amount, status)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14,
                 $15, $16, $17, $18, $19, $20, $21, $22, $23, 'confirmed')
         RETURNING *`,
        [
          bookingRef,
          input.hotelId,
          userId,
          String(hotel.name || '').slice(0, 150),
          String(hotel.address || '').slice(0, 255),
          hotel.hotel_photo ? String(hotel.hotel_photo) : null,
          String(hotel.checkin_time || '14:00').slice(0, 20),
          String(hotel.checkout_time || '11:00').slice(0, 20),
          input.roomType,
          input.checkIn,
          input.checkOut,
          nights,
          input.numRooms,
          input.numAdults,
          input.guestTitle,
          input.guestFirstName,
          input.guestLastName,
          input.guestEmail,
          input.guestPhone,
          input.cleanCoupon || null,
          input.tripSecure,
          input.paymentMode,
          totalAmount
        ]
      );
      insertedRow = rows[0];

      if (useKafka) {
        await client.query(
          `INSERT INTO booking_outbox
            (event_id, topic, partition_key, event_type, payload_json)
           VALUES ($1, $2, $3, $4, $5)`,
          [
            eventId,
            KAFKA_TOPICS.BOOKING,
            String(input.hotelId),
            'BOOKING_CONFIRMED',
            JSON.stringify({ booking: formatBookingRow(insertedRow), accountEmail })
          ]
        );
      }

      await client.query('COMMIT');
    } catch (txErr) {
      await client.query('ROLLBACK').catch(() => {});
      throw txErr;
    } finally {
      client.release();
    }

    const booking = formatBookingRow(insertedRow);
    await Promise.all([
      bumpCacheVersion(`bookings:${userId}`),
      delEncryptedCache(`bookings:user:${userId}`)
    ]);

    if (useKafka) {
      flushPendingOutbox().catch((outboxErr) => {
        console.warn('[booking-service] outbox flush deferred:', outboxErr.message);
      });
    } else {
      dispatchBookingConfirmation(booking, accountEmail).catch((mailErr) => {
        console.warn('[booking-service] confirmation email skipped:', mailErr.message);
      });
    }

    return res.status(201).json({ booking });
  } catch (err) {
    console.error('[booking-service] create booking error:', err.message);
    return res.status(500).json({ error: 'Booking failed' });
  }
});

export default router;
