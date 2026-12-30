import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';

const { Pool } = pg;

function resolveCaCertificate(serviceDir) {
  const inlineCa = process.env.POSTGRES_CA_CERT;
  if (inlineCa && inlineCa.trim()) {
    return inlineCa.replace(/\\n/g, '\n');
  }

  const defaultCaPath = path.join(serviceDir, 'certs', 'ca.pem');
  const configuredPath = process.env.POSTGRES_CA_PATH
    ? path.resolve(serviceDir, process.env.POSTGRES_CA_PATH)
    : defaultCaPath;

  if (fs.existsSync(configuredPath)) {
    return fs.readFileSync(configuredPath, 'utf8');
  }
  return null;
}

/** Build a tuned PostgreSQL Pool configuration with SSL/TLS support for Aiven Cloud. */
export function createPostgresPool(serviceDir, label = 'postgres') {
  const rawUrl = process.env.POSTGRES_URL;
  if (!rawUrl) {
    throw new Error('POSTGRES_URL is not configured');
  }

  const parsed = new URL(rawUrl);
  const sslMode = (parsed.searchParams.get('sslmode') || '').toLowerCase();

  // Strip ssl query params so pg-connection-string does not override explicit tls options
  parsed.searchParams.delete('sslmode');
  parsed.searchParams.delete('sslrootcert');
  parsed.searchParams.delete('sslcert');
  parsed.searchParams.delete('sslkey');

  const ca = resolveCaCertificate(serviceDir);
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
  const pool = new Pool({
    connectionString: parsed.toString(),
    ssl,
    max: maxConnections,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
    keepAlive: true,
    keepAliveInitialDelayMillis: 10_000,
    allowExitOnIdle: false
  });

  pool.on('error', (err) => {
    console.error(`[${label}] PostgreSQL pool error:`, err.message);
  });

  console.log(`[${label}] PostgreSQL pool initialized (${tlsModeLabel}, max=${maxConnections})`);
  return pool;
}
