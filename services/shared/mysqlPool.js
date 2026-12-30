import mysql from 'mysql2/promise';

/** Create a tuned MySQL connection pool using shared environment settings. */
export function createMysqlPool(defaultDatabase) {
  const host = process.env.MYSQL_HOST || '127.0.0.1';
  const isLoopback = host === '127.0.0.1' || host === 'localhost' || host === '::1';
  const allowPublicKeyRetrieval =
    process.env.MYSQL_ALLOW_PUBLIC_KEY_RETRIEVAL !== undefined
      ? process.env.MYSQL_ALLOW_PUBLIC_KEY_RETRIEVAL === 'true'
      : isLoopback;

  const connectionLimit = Math.min(50, Math.max(5, Number(process.env.MYSQL_POOL_SIZE) || 20));
  const maxIdle = Math.min(connectionLimit, Math.max(2, Number(process.env.MYSQL_POOL_MAX_IDLE) || 10));

  return mysql.createPool({
    host,
    port: Number(process.env.MYSQL_PORT || 3306),
    user: process.env.MYSQL_USER,
    password: process.env.MYSQL_PASSWORD,
    database: process.env.MYSQL_DATABASE || defaultDatabase,
    allowPublicKeyRetrieval,
    waitForConnections: true,
    connectionLimit,
    maxIdle,
    idleTimeout: Number(process.env.MYSQL_IDLE_TIMEOUT_MS) || 60_000,
    connectTimeout: Number(process.env.MYSQL_CONNECT_TIMEOUT_MS) || 10_000,
    enableKeepAlive: true,
    keepAliveInitialDelay: 10_000,
    queueLimit: 0
  });
}

/** Idempotently create a MySQL index if missing in the current schema. */
export async function ensureMysqlIndex(db, tableName, indexName, alterStatement) {
  const [existing] = await db.execute(
    `SELECT 1 FROM INFORMATION_SCHEMA.STATISTICS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND INDEX_NAME = ?
     LIMIT 1`,
    [tableName, indexName]
  );
  if (existing.length > 0) return false;

  try {
    await db.execute(alterStatement);
    return true;
  } catch (err) {
    // Handle race conditions cleanly if another process added the same index concurrently
    if (err.code === 'ER_DUP_KEYNAME') return false;
    throw err;
  }
}
