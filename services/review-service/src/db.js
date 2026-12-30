import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createPostgresPool } from '../../shared/postgresPool.js';

const SERVICE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

let pool;
let schemaReady = false;
let schemaPromise = null;

/** Return singleton tuned PostgreSQL Pool for review-service. */
export function getPool() {
  if (!pool) {
    pool = createPostgresPool(SERVICE_DIR, 'review-service');
  }
  return pool;
}

/** Check whether the PostgreSQL schema initialization has completed. */
export function isSchemaReady() {
  return schemaReady;
}

/** Ensure PostgreSQL hotel_reviews table and covering/filter indexes exist. */
export async function ensureReviewSchema() {
  if (schemaReady) return;
  if (schemaPromise) return schemaPromise;

  schemaPromise = (async () => {
    const db = getPool();
    await db.query(`
      CREATE TABLE IF NOT EXISTS hotel_reviews (
        id SERIAL PRIMARY KEY,
        hotel_id INTEGER NOT NULL,
        user_id INTEGER NOT NULL,
        reviewer_name VARCHAR(120) NOT NULL DEFAULT 'AppiTrip Guest',
        rating SMALLINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
        feedback TEXT NOT NULL DEFAULT '',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT uq_reviews_hotel_user UNIQUE (hotel_id, user_id)
      );
      CREATE INDEX IF NOT EXISTS idx_reviews_hotel_id_desc ON hotel_reviews (hotel_id, id DESC);
      CREATE INDEX IF NOT EXISTS idx_reviews_hotel_rating ON hotel_reviews (hotel_id, rating);
      CREATE INDEX IF NOT EXISTS idx_reviews_user_id_desc ON hotel_reviews (user_id, id DESC);
    `);
    schemaReady = true;
  })().finally(() => {
    schemaPromise = null;
  });

  return schemaPromise;
}
