import { Router } from 'express';
import { KAFKA_TOPICS, publishKafkaEvent } from '../../shared/kafkaClient.js';
import { buildPaginationMeta, parsePagination } from '../../shared/pagination.js';
import {
  bumpCacheVersion,
  getVersionedEncryptedCache,
  setVersionedEncryptedCache
} from '../../shared/redisCipher.js';
import { ensureReviewSchema, getPool } from './db.js';

const router = Router();

const CACHE_TTL_SECONDS = 300;
const verifiedHotelsCache = new Map();

function getAuthContext(req) {
  const userId = Number(req.get('x-user-id'));
  const userEmail = String(req.get('x-user-email') || '').trim();
  return {
    userId: Number.isInteger(userId) && userId > 0 ? userId : null,
    userEmail
  };
}

function formatReviewRow(row) {
  return {
    id: row.id,
    hotel_id: row.hotel_id,
    user_id: row.user_id,
    reviewer_name: row.reviewer_name,
    rating: Number(row.rating),
    feedback: row.feedback || '',
    updated_at: row.updated_at
  };
}

function deriveReviewerName(rawName, userEmail, userId) {
  const cleaned = String(rawName || '').trim().slice(0, 120);
  if (cleaned.length >= 2) return cleaned;
  if (userEmail && userEmail.includes('@')) {
    return userEmail.split('@')[0].replace(/[._-]+/g, ' ').slice(0, 120);
  }
  return `Traveler #${userId}`;
}

async function verifyHotelExists(hotelId) {
  const cachedUntil = verifiedHotelsCache.get(hotelId);
  if (cachedUntil && Date.now() < cachedUntil) return true;

  const baseUrl = (process.env.HOTEL_SERVICE_URL || 'http://127.0.0.1:4003').replace(/\/$/, '');
  const resp = await fetch(`${baseUrl}/hotels/${encodeURIComponent(hotelId)}`, {
    method: 'GET',
    headers: { 'x-internal-secret': process.env.INTERNAL_SERVICE_SECRET || '' },
    signal: AbortSignal.timeout(5_000)
  });

  if (resp.status === 404) return false;
  if (!resp.ok) throw new Error(`hotel-service verification failed (${resp.status})`);
  verifiedHotelsCache.set(hotelId, Date.now() + 5 * 60_000);
  return true;
}

/** Verify whether authenticated user has a confirmed/completed booking for this hotel via booking-service. */
async function verifyUserBookedHotel(hotelId, userId) {
  if (!userId) return false;
  const baseUrl = (process.env.BOOKING_SERVICE_URL || 'http://127.0.0.1:4004').replace(/\/$/, '');
  const resp = await fetch(
    `${baseUrl}/bookings/eligibility/${encodeURIComponent(hotelId)}`,
    {
      method: 'GET',
      headers: {
        'x-internal-secret': process.env.INTERNAL_SERVICE_SECRET || '',
        'x-user-id': String(userId)
      },
      signal: AbortSignal.timeout(5_000)
    }
  );

  if (resp.status === 401 || resp.status === 404) return false;
  if (!resp.ok) {
    throw new Error(`booking-service eligibility check failed (${resp.status})`);
  }

  const data = await resp.json();
  return Boolean(data?.eligible);
}

function validateReviewInput(body) {
  const hotelId = Number(body?.hotel_id);
  if (!Number.isInteger(hotelId) || hotelId <= 0) {
    return { error: 'Valid hotel_id is required' };
  }

  const rating = Number(body?.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    return { error: 'Rating must be between 1 and 5 stars' };
  }

  const feedback = String(body?.feedback || '').trim();
  if (feedback.length < 3 || feedback.length > 1000) {
    return { error: 'Feedback must be between 3 and 1000 characters' };
  }

  return {
    value: {
      hotelId,
      rating,
      feedback,
      reviewerName: body?.reviewer_name
    }
  };
}

async function fetchHotelReviewPage(hotelId, page, limit, ratingFilter) {
  const ns = `reviews:h${hotelId}`;
  const logicalKey = `p${page}:l${limit}:r${ratingFilter || 'all'}`;
  const cached = await getVersionedEncryptedCache(ns, logicalKey, CACHE_TTL_SECONDS);
  if (cached.hit && cached.data) {
    return cached.data;
  }

  await ensureReviewSchema();
  const pool = getPool();
  const offset = (page - 1) * limit;

  const listParams = ratingFilter ? [hotelId, ratingFilter, limit, offset] : [hotelId, limit, offset];
  const listSql = ratingFilter
    ? `SELECT id, hotel_id, user_id, reviewer_name, rating,
              LEFT(feedback, 1000) AS feedback, updated_at,
              COUNT(*) OVER() AS total_count
       FROM hotel_reviews
       WHERE hotel_id = $1 AND rating = $2
       ORDER BY id DESC
       LIMIT $3 OFFSET $4`
    : `SELECT id, hotel_id, user_id, reviewer_name, rating,
              LEFT(feedback, 1000) AS feedback, updated_at,
              COUNT(*) OVER() AS total_count
       FROM hotel_reviews
       WHERE hotel_id = $1
       ORDER BY id DESC
       LIMIT $2 OFFSET $3`;

  const summarySql = `
    SELECT
      COUNT(*)::int AS total_reviews,
      COALESCE(ROUND(AVG(rating)::numeric, 1), 0)::float AS avg_rating,
      COUNT(*) FILTER (WHERE rating = 5)::int AS star_5,
      COUNT(*) FILTER (WHERE rating = 4)::int AS star_4,
      COUNT(*) FILTER (WHERE rating = 3)::int AS star_3,
      COUNT(*) FILTER (WHERE rating = 2)::int AS star_2,
      COUNT(*) FILTER (WHERE rating = 1)::int AS star_1
    FROM hotel_reviews
    WHERE hotel_id = $1
  `;

  const [listRes, summaryRes] = await Promise.all([
    pool.query(listSql, listParams),
    pool.query(summarySql, [hotelId])
  ]);

  let filteredTotal =
    listRes.rows.length > 0 ? Number(listRes.rows[0].total_count || 0) : 0;
  if (listRes.rows.length === 0 && page > 1) {
    const countQuery = ratingFilter
      ? pool.query(
          'SELECT COUNT(*)::int AS total FROM hotel_reviews WHERE hotel_id = $1 AND rating = $2',
          [hotelId, ratingFilter]
        )
      : pool.query('SELECT COUNT(*)::int AS total FROM hotel_reviews WHERE hotel_id = $1', [hotelId]);
    const cRes = await countQuery;
    filteredTotal = Number(cRes.rows[0]?.total || 0);
  }

  const rawSummary = summaryRes.rows[0] || {};
  const payload = {
    reviews: listRes.rows.map(formatReviewRow),
    summary: {
      totalReviews: Number(rawSummary.total_reviews || 0),
      avgRating: Number(rawSummary.avg_rating || 0),
      breakdown: {
        5: Number(rawSummary.star_5 || 0),
        4: Number(rawSummary.star_4 || 0),
        3: Number(rawSummary.star_3 || 0),
        2: Number(rawSummary.star_2 || 0),
        1: Number(rawSummary.star_1 || 0)
      }
    },
    pagination: buildPaginationMeta(page, limit, filteredTotal)
  };

  setVersionedEncryptedCache(ns, logicalKey, payload, CACHE_TTL_SECONDS, cached.version).catch(() => {});
  return payload;
}

router.get('/hotel/:hotelId', async (req, res) => {
  try {
    const hotelId = Number(req.params.hotelId);
    if (!Number.isInteger(hotelId) || hotelId <= 0) {
      return res.status(400).json({ error: 'Invalid hotel ID' });
    }

    const { page, limit } = parsePagination(req.query, { defaultLimit: 6, maxLimit: 30 });
    const rawRating = Number.parseInt(req.query?.rating, 10);
    const ratingFilter = Number.isInteger(rawRating) && rawRating >= 1 && rawRating <= 5 ? rawRating : null;
    const { userId } = getAuthContext(req);

    const [pagePayload, myReviewRow, canReview] = await Promise.all([
      fetchHotelReviewPage(hotelId, page, limit, ratingFilter),
      userId
        ? ensureReviewSchema()
            .then(() =>
              getPool().query(
                `SELECT id, hotel_id, user_id, reviewer_name, rating,
                        LEFT(feedback, 1000) AS feedback, updated_at
                 FROM hotel_reviews
                 WHERE hotel_id = $1 AND user_id = $2
                 LIMIT 1`,
                [hotelId, userId]
              )
            )
            .then((r) => (r.rows[0] ? formatReviewRow(r.rows[0]) : null))
        : Promise.resolve(null),
      userId ? verifyUserBookedHotel(hotelId, userId).catch(() => false) : Promise.resolve(false)
    ]);

    return res.json({
      ...pagePayload,
      myReview: myReviewRow,
      canReview: Boolean(canReview)
    });
  } catch (err) {
    console.error('[review-service] list hotel reviews error:', err.message);
    return res.status(500).json({ error: 'Failed to load hotel reviews' });
  }
});

router.get('/my', async (req, res) => {
  try {
    const { userId } = getAuthContext(req);
    if (!userId) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const { page, limit, offset } = parsePagination(req.query, { defaultLimit: 10, maxLimit: 30 });
    const ns = `reviews:u${userId}`;
    const logicalKey = `p${page}:l${limit}`;
    const cached = await getVersionedEncryptedCache(ns, logicalKey, 120);
    if (cached.hit && cached.data) {
      return res.json(cached.data);
    }

    await ensureReviewSchema();
    const pool = getPool();
    const { rows } = await pool.query(
      `SELECT id, hotel_id, user_id, reviewer_name, rating,
              LEFT(feedback, 1000) AS feedback, updated_at,
              COUNT(*) OVER() AS total_count
       FROM hotel_reviews
       WHERE user_id = $1
       ORDER BY id DESC
       LIMIT $2 OFFSET $3`,
      [userId, limit, offset]
    );

    const total = rows.length > 0 ? Number(rows[0].total_count || 0) : 0;
    const payload = {
      reviews: rows.map(formatReviewRow),
      pagination: buildPaginationMeta(page, limit, total)
    };
    setVersionedEncryptedCache(ns, logicalKey, payload, 120, cached.version).catch(() => {});
    return res.json(payload);
  } catch (err) {
    console.error('[review-service] my reviews error:', err.message);
    return res.status(500).json({ error: 'Failed to load your reviews' });
  }
});

async function publishReviewSummaryEvent({ pool, hotelId, eventType, reviewId, userId }) {
  try {
    const { rows } = await pool.query(
      `SELECT COUNT(*)::int AS review_count,
              COALESCE(ROUND(AVG(rating)::numeric, 2), 0)::float AS avg_rating
       FROM hotel_reviews
       WHERE hotel_id = $1`,
      [hotelId]
    );
    const stats = rows[0] || { review_count: 0, avg_rating: 0 };
    await publishKafkaEvent({
      clientId: 'review-service',
      topic: KAFKA_TOPICS.REVIEW,
      key: String(hotelId),
      eventType,
      data: {
        hotelId,
        reviewId,
        userId,
        avgRating: Number(stats.avg_rating || 0),
        reviewCount: Number(stats.review_count || 0)
      }
    });
  } catch (err) {
    console.warn('[review-service] Kafka review event skipped:', err.message);
  }
}

router.post('/', async (req, res) => {
  try {
    const { userId, userEmail } = getAuthContext(req);
    if (!userId) {
      return res.status(401).json({ error: 'Login required to submit a review' });
    }

    const parsed = validateReviewInput(req.body);
    if (parsed.error) {
      return res.status(400).json({ error: parsed.error });
    }
    const { hotelId, rating, feedback, reviewerName } = parsed.value;

    const [hotelExists, hasCompletedBooking] = await Promise.all([
      verifyHotelExists(hotelId),
      verifyUserBookedHotel(hotelId, userId)
    ]);
    if (!hotelExists) {
      return res.status(404).json({ error: 'Hotel not found' });
    }
    if (!hasCompletedBooking) {
      return res.status(403).json({
        error: 'Only guests who have completed a booking for this hotel can rate and submit a review.'
      });
    }

    await ensureReviewSchema();
    const cleanReviewer = deriveReviewerName(reviewerName, userEmail, userId);
    const pool = getPool();
    const { rows } = await pool.query(
      `INSERT INTO hotel_reviews (hotel_id, user_id, reviewer_name, rating, feedback)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (hotel_id, user_id)
       DO UPDATE SET
         reviewer_name = EXCLUDED.reviewer_name,
         rating = EXCLUDED.rating,
         feedback = EXCLUDED.feedback,
         updated_at = NOW()
       RETURNING id, hotel_id, user_id, reviewer_name, rating, feedback, updated_at`,
      [hotelId, userId, cleanReviewer, rating, feedback]
    );

    await Promise.all([
      bumpCacheVersion(`reviews:h${hotelId}`),
      bumpCacheVersion(`reviews:u${userId}`)
    ]);

    const review = formatReviewRow(rows[0]);
    publishReviewSummaryEvent({
      pool,
      hotelId,
      eventType: 'REVIEW_UPSERTED',
      reviewId: review.id,
      userId
    });

    return res.status(201).json({ review });
  } catch (err) {
    console.error('[review-service] submit review error:', err.message);
    return res.status(500).json({ error: 'Failed to save review' });
  }
});

router.delete('/:id', async (req, res) => {
  try {
    const { userId } = getAuthContext(req);
    if (!userId) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const reviewId = Number(req.params.id);
    if (!Number.isInteger(reviewId) || reviewId <= 0) {
      return res.status(400).json({ error: 'Invalid review ID' });
    }

    await ensureReviewSchema();
    const pool = getPool();
    const { rows } = await pool.query(
      'DELETE FROM hotel_reviews WHERE id = $1 AND user_id = $2 RETURNING id, hotel_id',
      [reviewId, userId]
    );

    if (rows.length === 0) {
      return res.status(404).json({ error: 'Review not found or not owned by user' });
    }

    const { hotel_id: hotelId } = rows[0];
    await Promise.all([
      bumpCacheVersion(`reviews:h${hotelId}`),
      bumpCacheVersion(`reviews:u${userId}`)
    ]);

    publishReviewSummaryEvent({
      pool,
      hotelId,
      eventType: 'REVIEW_DELETED',
      reviewId,
      userId
    });

    return res.json({ deletedId: reviewId, hotelId });
  } catch (err) {
    console.error('[review-service] delete review error:', err.message);
    return res.status(500).json({ error: 'Failed to delete review' });
  }
});

export default router;
