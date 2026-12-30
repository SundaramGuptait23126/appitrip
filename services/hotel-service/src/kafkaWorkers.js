import {
  isKafkaConfigured,
  KAFKA_TOPICS,
  startKafkaConsumer,
  warmKafkaProducer
} from '../../shared/kafkaClient.js';
import { bumpCacheVersion, delEncryptedCache } from '../../shared/redisCipher.js';
import { ensureHotelSchema, getPool } from './db.js';

const CLIENT_ID = 'hotel-service';
const INVENTORY_GROUP = 'cg-hotel-inventory';
const RATING_GROUP = 'cg-hotel-rating';

let started = false;

/** Idempotently claim a Kafka event inside a MySQL transaction to avoid duplicate processing. */
async function processWithIdempotency(eventId, consumerGroup, fn) {
  await ensureHotelSchema();
  const conn = await getPool().getConnection();
  try {
    await conn.beginTransaction();
    const [res] = await conn.execute(
      'INSERT IGNORE INTO processed_kafka_events (event_id, consumer_group) VALUES (?, ?)',
      [String(eventId), consumerGroup]
    );
    if (res.affectedRows === 0) {
      await conn.rollback();
      return false;
    }

    await fn(conn);
    await conn.commit();
    return true;
  } catch (err) {
    await conn.rollback().catch(() => {});
    throw err;
  } finally {
    conn.release();
  }
}

/** Update MySQL room stock idempotently when BOOKING_CONFIRMED arrives from Kafka. */
export async function handleBookingInventoryEvent(event) {
  if (event?.eventType !== 'BOOKING_CONFIRMED' || !event?.data?.booking) return;
  const booking = event.data.booking;
  const hotelId = Number(booking.hotel_id);
  const roomsBooked = Math.max(1, Number(booking.rooms) || 1);
  if (!Number.isInteger(hotelId) || hotelId <= 0) return;

  const updated = await processWithIdempotency(event.eventId, INVENTORY_GROUP, async (conn) => {
    await conn.execute('UPDATE hotels SET stock = GREATEST(0, stock - ?) WHERE id = ?', [
      roomsBooked,
      hotelId
    ]);
  });

  if (updated) {
    await Promise.all([
      bumpCacheVersion('hotels'),
      delEncryptedCache(`hotels:item:${hotelId}`)
    ]);
  }
}

/** Synchronize hotel rating read-model when REVIEW_UPSERTED/DELETED arrives from Kafka. */
export async function handleReviewSummaryEvent(event) {
  if (
    event?.eventType !== 'REVIEW_UPSERTED' &&
    event?.eventType !== 'REVIEW_DELETED'
  ) {
    return;
  }

  const data = event.data || {};
  const hotelId = Number(data.hotelId);
  if (!Number.isInteger(hotelId) || hotelId <= 0) return;

  const avgRating = Number(data.avgRating || 0);
  const reviewCount = Math.max(0, Number(data.reviewCount) || 0);

  const updated = await processWithIdempotency(event.eventId, RATING_GROUP, async (conn) => {
    await conn.execute('UPDATE hotels SET avg_rating = ?, review_count = ? WHERE id = ?', [
      avgRating.toFixed(2),
      reviewCount,
      hotelId
    ]);
  });

  if (updated) {
    await Promise.all([
      bumpCacheVersion('hotels'),
      delEncryptedCache(`hotels:item:${hotelId}`)
    ]);
  }
}

/** Start hotel-service Kafka producer warmup + inventory & rating consumer groups. */
export function startHotelKafkaWorkers() {
  if (started || !isKafkaConfigured()) return;
  started = true;

  warmKafkaProducer(CLIENT_ID);

  startKafkaConsumer({
    clientId: CLIENT_ID,
    groupId: INVENTORY_GROUP,
    topics: KAFKA_TOPICS.BOOKING,
    onEvent: handleBookingInventoryEvent
  }).catch((err) => {
    console.warn('[hotel-service] Kafka inventory consumer skipped:', err.message);
  });

  startKafkaConsumer({
    clientId: CLIENT_ID,
    groupId: RATING_GROUP,
    topics: KAFKA_TOPICS.REVIEW,
    onEvent: handleReviewSummaryEvent
  }).catch((err) => {
    console.warn('[hotel-service] Kafka rating consumer skipped:', err.message);
  });
}
