import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createPostgresPool } from '../../shared/postgresPool.js';

const SERVICE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

let pool;
let schemaReady = false;
let schemaPromise = null;

/** Return singleton PostgreSQL connection pool for booking-service. */
export function getPool() {
  if (!pool) {
    pool = createPostgresPool(SERVICE_DIR, 'booking-service');
  }
  return pool;
}

/** Check whether the PostgreSQL schema initialization has completed. */
export function isSchemaReady() {
  return schemaReady;
}

/** Ensure PostgreSQL bookings table and indexes exist (memoized with retry on failure). */
export async function ensureBookingSchema() {
  if (schemaReady) return;
  if (schemaPromise) return schemaPromise;

  schemaPromise = (async () => {
    const db = getPool();
    await db.query(`
      CREATE TABLE IF NOT EXISTS bookings (
        id SERIAL PRIMARY KEY,
        booking_ref VARCHAR(32) NOT NULL UNIQUE,
        hotel_id INTEGER NOT NULL,
        user_id INTEGER NOT NULL,
        hotel_name VARCHAR(150) NOT NULL DEFAULT '',
        hotel_address VARCHAR(255) NOT NULL DEFAULT '',
        hotel_photo TEXT NULL,
        checkin_time VARCHAR(20) NOT NULL DEFAULT '14:00',
        checkout_time VARCHAR(20) NOT NULL DEFAULT '11:00',
        room_type VARCHAR(100) NOT NULL DEFAULT 'DELUXE DOUBLE AC ROOM',
        check_in VARCHAR(20) NOT NULL,
        check_out VARCHAR(20) NOT NULL,
        nights INTEGER NOT NULL DEFAULT 1,
        rooms INTEGER NOT NULL DEFAULT 1,
        adults INTEGER NOT NULL DEFAULT 2,
        guest_title VARCHAR(10) NOT NULL DEFAULT 'Mr',
        guest_first_name VARCHAR(80) NOT NULL,
        guest_last_name VARCHAR(80) NOT NULL,
        guest_email VARCHAR(191) NOT NULL,
        guest_phone VARCHAR(30) NOT NULL,
        coupon_code VARCHAR(40) NULL,
        trip_secure BOOLEAN NOT NULL DEFAULT FALSE,
        payment_mode VARCHAR(30) NOT NULL DEFAULT 'pay_now',
        total_amount NUMERIC(10, 2) NOT NULL,
        status VARCHAR(30) NOT NULL DEFAULT 'confirmed',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_bookings_user ON bookings (user_id, id DESC);
      CREATE INDEX IF NOT EXISTS idx_bookings_hotel_id ON bookings (hotel_id);
      CREATE INDEX IF NOT EXISTS idx_bookings_user_hotel_status ON bookings (user_id, hotel_id) WHERE status IN ('confirmed', 'completed');
      CREATE INDEX IF NOT EXISTS idx_bookings_created_at ON bookings (created_at DESC);

      CREATE TABLE IF NOT EXISTS booking_outbox (
        id BIGSERIAL PRIMARY KEY,
        event_id VARCHAR(64) NOT NULL UNIQUE,
        topic VARCHAR(120) NOT NULL,
        partition_key VARCHAR(64) NOT NULL,
        event_type VARCHAR(80) NOT NULL,
        payload_json TEXT NOT NULL,
        published_at TIMESTAMPTZ NULL,
        attempts INTEGER NOT NULL DEFAULT 0,
        last_error TEXT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_booking_outbox_pending ON booking_outbox (published_at, id ASC);

      CREATE TABLE IF NOT EXISTS booking_processed_events (
        event_id VARCHAR(64) NOT NULL,
        consumer_group VARCHAR(64) NOT NULL,
        processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY (event_id, consumer_group)
      );
    `);
    schemaReady = true;
  })().finally(() => {
    schemaPromise = null;
  });

  return schemaPromise;
}
