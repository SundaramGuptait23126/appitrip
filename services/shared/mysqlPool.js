import mysql from 'mysql2/promise';

/** Create a MySQL connection pool using shared environment settings. */
export function createMysqlPool(defaultDatabase) {
  const host = process.env.MYSQL_HOST || '127.0.0.1';
  const isLoopback = host === '127.0.0.1' || host === 'localhost' || host === '::1';
  const allowPublicKeyRetrieval =
    process.env.MYSQL_ALLOW_PUBLIC_KEY_RETRIEVAL !== undefined
      ? process.env.MYSQL_ALLOW_PUBLIC_KEY_RETRIEVAL === 'true'
      : isLoopback;

  return mysql.createPool({
    host,
    port: Number(process.env.MYSQL_PORT || 3306),
    user: process.env.MYSQL_USER,
    password: process.env.MYSQL_PASSWORD,
    database: process.env.MYSQL_DATABASE || defaultDatabase,
    allowPublicKeyRetrieval,
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0
  });
}
