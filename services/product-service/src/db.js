import { createMysqlPool, ensureMysqlIndex } from '../../shared/mysqlPool.js';

let pool;

export function getPool() {
  if (!pool) {
    pool = createMysqlPool('product_db');
  }
  return pool;
}

/** Ensure products table and composite lookup/sort indexes exist in product_db. */
export async function ensureProductSchema() {
  const db = getPool();
  await db.execute(`
    CREATE TABLE IF NOT EXISTS products (
      id INT UNSIGNED NOT NULL AUTO_INCREMENT,
      name VARCHAR(150) NOT NULL,
      description TEXT NULL,
      price DECIMAL(10, 2) NOT NULL,
      stock INT NOT NULL DEFAULT 0,
      created_by INT UNSIGNED NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      KEY idx_products_created_by (created_by),
      KEY idx_products_price_id (price, id DESC),
      KEY idx_products_name (name)
    ) ENGINE=InnoDB
  `);

  await ensureMysqlIndex(
    db,
    'products',
    'idx_products_price_id',
    'ALTER TABLE products ADD INDEX idx_products_price_id (price, id DESC)'
  );
  await ensureMysqlIndex(
    db,
    'products',
    'idx_products_name',
    'ALTER TABLE products ADD INDEX idx_products_name (name)'
  );
}
