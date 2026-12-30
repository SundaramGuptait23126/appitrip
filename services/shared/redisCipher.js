import crypto from 'node:crypto';
import fs from 'node:fs';
import Redis from 'ioredis';
import { decryptEnvelope, encryptEnvelope } from './cipher.js';

let client = null;
let initAttempted = false;
let cooldownUntil = 0;
let loggedOffline = false;
const l1Cache = new Map();
const MAX_L1_ENTRIES = 400;
const L1_DEFAULT_TTL_MS = 15_000;

function clearL1Namespace(namespace) {
  const prefix = `${namespace}|`;
  for (const key of l1Cache.keys()) {
    if (key.startsWith(prefix)) {
      l1Cache.delete(key);
    }
  }
}

function setL1Entry(namespace, logicalKey, value, ttlMs = L1_DEFAULT_TTL_MS) {
  if (l1Cache.size >= MAX_L1_ENTRIES) {
    const oldest = l1Cache.keys().next().value;
    if (oldest !== undefined) l1Cache.delete(oldest);
  }
  l1Cache.set(`${namespace}|${logicalKey}`, {
    value,
    expiresAt: Date.now() + ttlMs
  });
}

function getCipherKeys() {
  const aesKey = process.env.REDIS_AES_KEY;
  const hmacKey = process.env.REDIS_HMAC_KEY;
  if (!aesKey || !hmacKey) return null;
  return { aesKey, hmacKey };
}

function hashCacheKey(logicalKey, hmacKey) {
  return `enc:${crypto.createHmac('sha256', hmacKey).update(logicalKey).digest('hex')}`;
}

function getClient() {
  if (Date.now() < cooldownUntil) return null;

  const redisUrl = process.env.REDIS_URL;
  if (!redisUrl || !getCipherKeys()) return null;

  if (!client && !initAttempted) {
    initAttempted = true;
    try {
      const parsed = new URL(redisUrl);
      const isTls = parsed.protocol === 'rediss:';
      const safeHost = parsed.hostname;
      const tls = isTls
        ? {
            servername: safeHost,
            minVersion: 'TLSv1.2',
            ciphers:
              'TLS_AES_256_GCM_SHA384:TLS_CHACHA20_POLY1305_SHA256:ECDHE-ECDSA-AES256-GCM-SHA384:ECDHE-RSA-AES256-GCM-SHA384',
            rejectUnauthorized: process.env.REDIS_TLS_REJECT_UNAUTHORIZED !== 'false',
            ...(process.env.REDIS_CA_PATH ? { ca: [fs.readFileSync(process.env.REDIS_CA_PATH)] } : {})
          }
        : undefined;

      client = new Redis(redisUrl, {
        tls,
        connectTimeout: 4000,
        commandTimeout: 2500,
        maxRetriesPerRequest: 1,
        enableReadyCheck: true,
        retryStrategy: (times) => (times <= 2 ? 2000 : 60_000)
      });

      client.on('ready', () => {
        loggedOffline = false;
        cooldownUntil = 0;
        console.log(`[redis-cipher] connected over TLS cipher suite (${safeHost})`);
      });

      client.on('error', (err) => {
        cooldownUntil = Date.now() + 60_000;
        if (!loggedOffline) {
          loggedOffline = true;
          console.warn('[redis-cipher] unavailable, falling back to MySQL:', err.code || err.message);
        }
      });
    } catch (err) {
      cooldownUntil = Date.now() + 30_000;
      console.warn('[redis-cipher] initialization skipped:', err.message);
      client = null;
    }
  }

  return client;
}

/** Read and AES-256-GCM decrypt a cached value from Redis/Valkey. */
export async function getEncryptedCache(logicalKey, ttlSeconds = 60) {
  const redis = getClient();
  const keys = getCipherKeys();
  if (!redis || redis.status !== 'ready' || !keys) return null;

  try {
    const raw = await redis.get(hashCacheKey(logicalKey, keys.hmacKey));
    if (!raw) return null;
    const envelope = JSON.parse(raw);
    return decryptEnvelope(envelope, keys.aesKey, keys.hmacKey, (ttlSeconds + 5) * 1000);
  } catch {
    return null;
  }
}

/** Encrypt with AES-256-GCM + HMAC-SHA256 and store in Redis/Valkey with TTL. */
export async function setEncryptedCache(logicalKey, value, ttlSeconds = 60) {
  const redis = getClient();
  const keys = getCipherKeys();
  if (!redis || redis.status !== 'ready' || !keys) return false;

  try {
    const envelope = encryptEnvelope(value, keys.aesKey, keys.hmacKey);
    await redis.set(
      hashCacheKey(logicalKey, keys.hmacKey),
      JSON.stringify(envelope),
      'EX',
      ttlSeconds
    );
    return true;
  } catch {
    return false;
  }
}

/** Remove one or more opaque encrypted cache entries. */
export async function delEncryptedCache(...logicalKeys) {
  const redis = getClient();
  const keys = getCipherKeys();
  if (!redis || redis.status !== 'ready' || !keys || logicalKeys.length === 0) return;

  try {
    const hashed = logicalKeys.map((k) => hashCacheKey(k, keys.hmacKey));
    await redis.del(...hashed);
  } catch {
    // Non-fatal fallback
  }
}

/** Wait briefly for TLS Redis connection in one-shot scripts, then return client or null. */
async function waitForReadyClient() {
  const redis = getClient();
  const keys = getCipherKeys();
  if (!redis || !keys) return null;

  if (redis.status !== 'ready') {
    await new Promise((resolve) => {
      const timer = setTimeout(resolve, 3500);
      redis.once('ready', () => {
        clearTimeout(timer);
        resolve();
      });
      redis.once('error', () => {
        clearTimeout(timer);
        resolve();
      });
    });
  }
  return redis.status === 'ready' ? { redis, keys } : null;
}

/** Eagerly establish the encrypted TLS Redis/Valkey connection during service boot. */
export async function warmRedisClient() {
  const ready = await waitForReadyClient();
  return Boolean(ready);
}

/** Read the current opaque O(1) cache version for a paginated namespace. */
export async function getCacheVersion(namespace) {
  const redis = getClient();
  const keys = getCipherKeys();
  if (!redis || redis.status !== 'ready' || !keys) return '0';

  try {
    const val = await redis.get(hashCacheKey(`ver:${namespace}`, keys.hmacKey));
    return val || '1';
  } catch {
    return '0';
  }
}

/** Atomically advance the opaque cache version to invalidate all paginated keys in O(1). */
export async function bumpCacheVersion(namespace) {
  clearL1Namespace(namespace);
  const redis = getClient();
  const keys = getCipherKeys();
  if (!redis || redis.status !== 'ready' || !keys) return;

  try {
    await redis.incr(hashCacheKey(`ver:${namespace}`, keys.hmacKey));
  } catch {
    // Non-fatal fallback
  }
}

/**
 * Fetch a versioned encrypted cache entry using L1 memory + single-RTT Valkey MGET.
 * Returns `{ hit: true, data, version }` on hit, or `{ hit: false, version }` on miss.
 */
export async function getVersionedEncryptedCache(
  namespace,
  logicalKey,
  ttlSeconds = 300,
  l1TtlMs = L1_DEFAULT_TTL_MS
) {
  const l1Key = `${namespace}|${logicalKey}`;
  const l1Hit = l1Cache.get(l1Key);
  if (l1Hit && Date.now() < l1Hit.expiresAt) {
    return { hit: true, data: l1Hit.value, version: null };
  }
  if (l1Hit) l1Cache.delete(l1Key);

  const redis = getClient();
  const keys = getCipherKeys();
  if (!redis || redis.status !== 'ready' || !keys) {
    return { hit: false, version: '1' };
  }

  try {
    const dataHash = hashCacheKey(`${namespace}:${logicalKey}`, keys.hmacKey);
    const verHash = hashCacheKey(`ver:${namespace}`, keys.hmacKey);
    const [rawData, rawVer] = await redis.mget(dataHash, verHash);
    const activeVer = rawVer || '1';
    if (!rawData) {
      return { hit: false, version: activeVer };
    }

    const envelope = JSON.parse(rawData);
    const parsed = decryptEnvelope(envelope, keys.aesKey, keys.hmacKey, (ttlSeconds + 5) * 1000);
    if (!parsed || parsed._cv !== activeVer) {
      return { hit: false, version: activeVer };
    }

    setL1Entry(namespace, logicalKey, parsed.data, Math.min(l1TtlMs, ttlSeconds * 1000));
    return { hit: true, data: parsed.data, version: activeVer };
  } catch {
    return { hit: false, version: '1' };
  }
}

/** Store a versioned encrypted cache entry in L1 memory + AES-256-GCM encrypted Valkey. */
export async function setVersionedEncryptedCache(
  namespace,
  logicalKey,
  value,
  ttlSeconds = 300,
  version = '1',
  l1TtlMs = L1_DEFAULT_TTL_MS
) {
  setL1Entry(namespace, logicalKey, value, Math.min(l1TtlMs, ttlSeconds * 1000));

  const redis = getClient();
  const keys = getCipherKeys();
  if (!redis || redis.status !== 'ready' || !keys) return false;

  try {
    const envelope = encryptEnvelope({ _cv: version, data: value }, keys.aesKey, keys.hmacKey);
    await redis.set(
      hashCacheKey(`${namespace}:${logicalKey}`, keys.hmacKey),
      JSON.stringify(envelope),
      'EX',
      ttlSeconds
    );
    return true;
  } catch {
    return false;
  }
}

/** Wait briefly for TLS Redis connection in one-shot scripts, then clear/bump cache keys. */
export async function clearCacheWhenReady(...logicalKeys) {
  const ready = await waitForReadyClient();
  if (!ready || logicalKeys.length === 0) return;
  await delEncryptedCache(...logicalKeys);
}

/** Wait briefly for TLS Redis connection in one-shot scripts, then bump namespace version. */
export async function bumpCacheVersionWhenReady(namespace) {
  const ready = await waitForReadyClient();
  if (!ready) return;
  await bumpCacheVersion(namespace);
}
