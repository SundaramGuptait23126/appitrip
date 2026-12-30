import bcrypt from 'bcryptjs';
import { createMysqlPool, ensureMysqlIndex } from '../../shared/mysqlPool.js';

let pool;

export function getPool() {
  if (!pool) {
    pool = createMysqlPool('auth_db');
  }
  return pool;
}

/** Ensure required auth_db columns and configured admin user exist. */
export async function ensureAuthSchema() {
  const db = getPool();
  const [cols] = await db.execute(
    "SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'refresh_tokens' AND COLUMN_NAME = 'revoked'"
  );
  if (cols.length === 0) {
    await db.execute('ALTER TABLE refresh_tokens ADD COLUMN revoked TINYINT(1) NOT NULL DEFAULT 0');
    console.log('[auth-service] added missing revoked column to refresh_tokens');
  }

  await db.execute(`
    CREATE TABLE IF NOT EXISTS email_otps (
      purpose VARCHAR(20) NOT NULL,
      email VARCHAR(191) NOT NULL,
      otp_hash VARCHAR(64) NOT NULL,
      attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,
      expires_at BIGINT NOT NULL,
      last_sent_at BIGINT NOT NULL,
      PRIMARY KEY (purpose, email),
      KEY idx_email_otps_expires_at (expires_at)
    ) ENGINE=InnoDB
  `);

  await ensureMysqlIndex(db, 'users', 'idx_users_role', 'ALTER TABLE users ADD INDEX idx_users_role (role)');
  await ensureMysqlIndex(
    db,
    'refresh_tokens',
    'idx_refresh_tokens_expires_at',
    'ALTER TABLE refresh_tokens ADD INDEX idx_refresh_tokens_expires_at (expires_at)'
  );
  await ensureMysqlIndex(
    db,
    'email_otps',
    'idx_email_otps_expires_at',
    'ALTER TABLE email_otps ADD INDEX idx_email_otps_expires_at (expires_at)'
  );

  const adminEmail = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD || '';
  const adminName = (process.env.ADMIN_NAME || 'AppiTrip Admin').trim();

  if (adminEmail && adminPassword.length >= 8) {
    const passwordHash = await bcrypt.hash(adminPassword, 10);
    const [existing] = await db.execute('SELECT id FROM users WHERE email = ? LIMIT 1', [adminEmail]);
    if (existing.length === 0) {
      await db.execute(
        'INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)',
        [adminName, adminEmail, passwordHash, 'admin']
      );
      console.log(`[auth-service] seeded admin user: ${adminEmail}`);
    } else {
      await db.execute(
        'UPDATE users SET role = ?, password_hash = ? WHERE id = ?',
        ['admin', passwordHash, existing[0].id]
      );
      console.log(`[auth-service] verified admin role for: ${adminEmail}`);
    }
  }
}
