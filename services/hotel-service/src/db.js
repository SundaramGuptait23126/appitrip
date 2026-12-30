import { createMysqlPool, ensureMysqlIndex } from '../../shared/mysqlPool.js';

let pool;

export function getPool() {
  if (!pool) {
    pool = createMysqlPool('hotel_db');
  }
  return pool;
}

const REQUIRED_HOTEL_COLUMNS = [
  ['address', "VARCHAR(255) NOT NULL DEFAULT ''"],
  ['hotel_photo', 'MEDIUMTEXT NULL'],
  ['room_photos', 'LONGTEXT NULL'],
  ['checkin_time', "VARCHAR(20) NOT NULL DEFAULT '14:00'"],
  ['checkout_time', "VARCHAR(20) NOT NULL DEFAULT '11:00'"],
  ['avg_rating', 'DECIMAL(3, 2) NOT NULL DEFAULT 0.00'],
  ['review_count', 'INT NOT NULL DEFAULT 0']
];

/** Ensure hotels table and columns exist in hotel_db. */
export async function ensureHotelSchema() {
  const db = getPool();
  await db.execute(`
    CREATE TABLE IF NOT EXISTS hotels (
      id INT UNSIGNED NOT NULL AUTO_INCREMENT,
      name VARCHAR(150) NOT NULL,
      address VARCHAR(255) NOT NULL DEFAULT '',
      description TEXT NULL,
      hotel_photo MEDIUMTEXT NULL,
      room_photos LONGTEXT NULL,
      price DECIMAL(10, 2) NOT NULL,
      checkin_time VARCHAR(20) NOT NULL DEFAULT '14:00',
      checkout_time VARCHAR(20) NOT NULL DEFAULT '11:00',
      stock INT NOT NULL DEFAULT 10,
      created_by INT UNSIGNED NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      KEY idx_hotels_created_by (created_by),
      KEY idx_hotels_price_id (price, id DESC),
      KEY idx_hotels_name (name),
      FULLTEXT KEY idx_hotels_search (name, address, description)
    ) ENGINE=InnoDB
  `);

  const [cols] = await db.execute(
    "SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'hotels'"
  );
  const existing = new Set(cols.map((row) => row.COLUMN_NAME));
  for (const [colName, colDef] of REQUIRED_HOTEL_COLUMNS) {
    if (!existing.has(colName)) {
      await db.execute(`ALTER TABLE hotels ADD COLUMN ${colName} ${colDef}`);
      console.log(`[hotel-service] added column ${colName} to hotels`);
    }
  }

  await ensureMysqlIndex(
    db,
    'hotels',
    'idx_hotels_price_id',
    'ALTER TABLE hotels ADD INDEX idx_hotels_price_id (price, id DESC)'
  );
  await ensureMysqlIndex(
    db,
    'hotels',
    'idx_hotels_name',
    'ALTER TABLE hotels ADD INDEX idx_hotels_name (name)'
  );
  await ensureMysqlIndex(
    db,
    'hotels',
    'idx_hotels_search',
    'ALTER TABLE hotels ADD FULLTEXT INDEX idx_hotels_search (name, address, description)'
  );

  await db.execute(`
    CREATE TABLE IF NOT EXISTS processed_kafka_events (
      event_id VARCHAR(64) NOT NULL,
      consumer_group VARCHAR(64) NOT NULL,
      processed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (event_id, consumer_group)
    ) ENGINE=InnoDB
  `);
}
