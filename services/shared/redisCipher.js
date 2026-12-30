import crypto from 'node:crypto';
import fs from 'node:fs';
import Redis from 'ioredis';
import { decryptEnvelope, encryptEnvelope } from './cipher.js';

let client = null;
let initAttempted = false;
let cooldownUntil = 0;
let loggedOffline = false;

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
      const tls = isTls
        ? {
            servername: parsed.hostname,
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
        console.log('[redis-cipher] connected over TLS cipher suite');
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

/** Wait briefly for TLS Redis connection in one-shot scripts, then clear cache keys. */
export async function clearCacheWhenReady(...logicalKeys) {
  const redis = getClient();
  const keys = getCipherKeys();
  if (!redis || !keys || logicalKeys.length === 0) return;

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
  await delEncryptedCache(...logicalKeys);
}
