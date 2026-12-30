import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const { Pool } = pg;

const SERVICE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_CA_PATH = path.join(SERVICE_DIR, 'certs', 'ca.pem');

let pool;
let schemaReady = false;
let schemaPromise = null;

function resolveCaCertificate() {
  const inlineCa = process.env.POSTGRES_CA_CERT;
  if (inlineCa && inlineCa.trim()) {
    return inlineCa.replace(/\\n/g, '\n');
  }

  const configuredPath = process.env.POSTGRES_CA_PATH
    ? path.resolve(SERVICE_DIR, process.env.POSTGRES_CA_PATH)
    : DEFAULT_CA_PATH;

  if (fs.existsSync(configuredPath)) {
    return fs.readFileSync(configuredPath, 'utf8');
  }
  return null;
}

function buildPostgresConfig() {
  const rawUrl = process.env.POSTGRES_URL;
  if (!rawUrl) {
    throw new Error('POSTGRES_URL is not configured');
  }

  const parsed = new URL(rawUrl);
  const sslMode = (parsed.searchParams.get('sslmode') || '').toLowerCase();

  // Strip ssl query params so pg-connection-string does not override our explicit ssl block
  parsed.searchParams.delete('sslmode');
  parsed.searchParams.delete('sslrootcert');
  parsed.searchParams.delete('sslcert');
  parsed.searchParams.delete('sslkey');

  const ca = resolveCaCertificate();
  let ssl;
  let tlsModeLabel = 'disabled';

  if (ca) {
    ssl = { rejectUnauthorized: true, ca };
    tlsModeLabel = 'TLS (Aiven CA verified)';
  } else if (sslMode === 'disable') {
    ssl = false;
  } else {
    const strict = process.env.PG_SSL_REJECT_UNAUTHORIZED === 'true';
    ssl = { rejectUnauthorized: strict };
    tlsModeLabel = strict ? 'TLS (strict CA)' : 'TLS (encrypted channel)';
  }

  const maxConnections = Math.min(20, Math.max(1, Number(process.env.PG_POOL_MAX) || 20));
  return {
    tlsModeLabel,
    poolConfig: {
      connectionString: parsed.toString(),
      ssl,
      max: maxConnections,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
      keepAlive: true,
      keepAliveInitialDelayMillis: 10_000,
      allowExitOnIdle: false
    }
  };
}

/** Return singleton PostgreSQL connection pool for booking-service. */
export function getPool() {
  if (!pool) {
    const { poolConfig, tlsModeLabel } = buildPostgresConfig();
    pool = new Pool(poolConfig);
    pool.on('error', (err) => {
      console.error('[booking-service] PostgreSQL pool error:', err.message);
    });
    console.log(`[booking-service] PostgreSQL pool initialized (${tlsModeLabel}, max=${poolConfig.max})`);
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
      CREATE INDEX IF NOT EXISTS idx_bookings_created_at ON bookings (created_at DESC);
    `);
    schemaReady = true;
  })().finally(() => {
    schemaPromise = null;
  });

  return schemaPromise;
}
