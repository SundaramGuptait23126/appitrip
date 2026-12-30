import {
  isKafkaConfigured,
  KAFKA_TOPICS,
  publishKafkaEvent,
  startKafkaConsumer,
  warmKafkaProducer
} from '../../shared/kafkaClient.js';
import { dispatchBookingConfirmation } from './bookingMailer.js';
import { ensureBookingSchema, getPool } from './db.js';

const CLIENT_ID = 'booking-service';
const MAILER_GROUP = 'cg-booking-mailer';
const SWEEP_INTERVAL_MS = 15_000;

let flushing = false;
let workersStarted = false;
let sweepTimer = null;

/** Flush pending transactional outbox rows to Aiven Apache Kafka cleanly. */
export async function flushPendingOutbox({ limit = 25 } = {}) {
  if (!isKafkaConfigured() || flushing) return 0;
  flushing = true;
  let publishedCount = 0;

  try {
    await ensureBookingSchema();
    const pool = getPool();
    const { rows } = await pool.query(
      `SELECT id, event_id, topic, partition_key, event_type, payload_json
       FROM booking_outbox
       WHERE published_at IS NULL
       ORDER BY id ASC
       LIMIT $1`,
      [limit]
    );

    for (const row of rows) {
      try {
        const data = JSON.parse(row.payload_json);
        await publishKafkaEvent({
          clientId: CLIENT_ID,
          topic: row.topic,
          key: row.partition_key,
          eventType: row.event_type,
          eventId: row.event_id,
          data
        });
        await pool.query('UPDATE booking_outbox SET published_at = NOW(), last_error = NULL WHERE id = $1', [
          row.id
        ]);
        publishedCount += 1;
      } catch (err) {
        await pool.query(
          'UPDATE booking_outbox SET attempts = attempts + 1, last_error = $1 WHERE id = $2',
          [String(err.message || 'Publish error').slice(0, 500), row.id]
        );
      }
    }
  } catch (err) {
    console.warn('[booking-outbox] flush skipped:', err.message);
  } finally {
    flushing = false;
  }

  return publishedCount;
}

/** Handle BOOKING_CONFIRMED event idempotently to deliver voucher emails with retries + DLQ. */
export async function handleBookingMailerEvent(event) {
  if (event?.eventType !== 'BOOKING_CONFIRMED' || !event?.data?.booking) return;

  await ensureBookingSchema();
  const pool = getPool();
  const { rows: alreadyDone } = await pool.query(
    'SELECT 1 FROM booking_processed_events WHERE event_id = $1 AND consumer_group = $2 LIMIT 1',
    [event.eventId, MAILER_GROUP]
  );
  if (alreadyDone.length > 0) return;

  const { booking, accountEmail = '' } = event.data;
  await dispatchBookingConfirmation(booking, accountEmail);

  await pool.query(
    `INSERT INTO booking_processed_events (event_id, consumer_group)
     VALUES ($1, $2)
     ON CONFLICT (event_id, consumer_group) DO NOTHING`,
    [event.eventId, MAILER_GROUP]
  );
}

/** Start Kafka producer warmup, periodic outbox sweeper, and cg-booking-mailer consumer. */
export function startBookingKafkaWorkers() {
  if (workersStarted || !isKafkaConfigured()) return;
  workersStarted = true;

  warmKafkaProducer(CLIENT_ID);
  flushPendingOutbox().catch(() => {});

  if (!sweepTimer) {
    sweepTimer = setInterval(() => {
      flushPendingOutbox().catch(() => {});
    }, SWEEP_INTERVAL_MS);
    sweepTimer.unref();
  }

  startKafkaConsumer({
    clientId: CLIENT_ID,
    groupId: MAILER_GROUP,
    topics: KAFKA_TOPICS.BOOKING,
    onEvent: handleBookingMailerEvent
  }).catch((err) => {
    console.warn('[booking-service] Kafka mailer consumer failed to start:', err.message);
  });
}
