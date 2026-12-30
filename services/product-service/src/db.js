import { createMysqlPool } from '../../shared/mysqlPool.js';

let pool;

export function getPool() {
  if (!pool) {
    pool = createMysqlPool('product_db');
  }
  return pool;
}
