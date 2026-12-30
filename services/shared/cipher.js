import crypto from 'node:crypto';

const ALGO = 'aes-256-gcm';
const DEFAULT_MAX_AGE_MS = 5 * 60 * 1000;

/** Derive a 32-byte key from a 64-char hex key or arbitrary secret string. */
export function deriveKey32(secret) {
  if (!secret || typeof secret !== 'string') {
    throw new Error('Cipher secret is required');
  }
  if (/^[0-9a-fA-F]{64}$/.test(secret)) {
    return Buffer.from(secret, 'hex');
  }
  return crypto.createHash('sha256').update(secret).digest();
}

function signHmac(hmacSecret, payload) {
  return crypto.createHmac('sha256', hmacSecret).update(payload).digest('hex');
}

function verifyHmac(hmacSecret, payload, providedSig) {
  if (!providedSig || typeof providedSig !== 'string') return false;
  const expected = signHmac(hmacSecret, payload);
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(providedSig, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/** Encrypt a JSON-serializable payload with AES-256-GCM + HMAC-SHA256. */
export function encryptEnvelope(data, aesSecret, hmacSecret) {
  const key = deriveKey32(aesSecret);
  const iv = crypto.randomBytes(12);
  const plaintext = JSON.stringify({
    data,
    _ts: Date.now(),
    _nonce: crypto.randomBytes(12).toString('hex')
  });

  const cipher = crypto.createCipheriv(ALGO, key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();

  const ivB64 = iv.toString('base64');
  const tagB64 = tag.toString('base64');
  const ctB64 = encrypted.toString('base64');
  const sig = signHmac(hmacSecret, `${ivB64}.${tagB64}.${ctB64}`);

  return { iv: ivB64, tag: tagB64, ciphertext: ctB64, sig };
}

/** Decrypt and verify an AES-256-GCM + HMAC-SHA256 envelope. */
export function decryptEnvelope(envelope, aesSecret, hmacSecret, maxAgeMs = DEFAULT_MAX_AGE_MS) {
  if (!envelope || typeof envelope !== 'object') {
    throw new Error('Missing encrypted envelope');
  }
  const { iv, tag, ciphertext, sig } = envelope;
  if (!iv || !tag || !ciphertext || !sig) {
    throw new Error('Malformed encrypted envelope');
  }
  if (!verifyHmac(hmacSecret, `${iv}.${tag}.${ciphertext}`, sig)) {
    throw new Error('Invalid envelope signature');
  }

  const key = deriveKey32(aesSecret);
  const decipher = crypto.createDecipheriv(ALGO, key, Buffer.from(iv, 'base64'));
  decipher.setAuthTag(Buffer.from(tag, 'base64'));

  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(ciphertext, 'base64')),
    decipher.final()
  ]).toString('utf8');

  const parsed = JSON.parse(decrypted);
  if (typeof parsed._ts !== 'number' || Math.abs(Date.now() - parsed._ts) > maxAgeMs) {
    throw new Error('Expired encrypted envelope');
  }
  return parsed.data;
}

/** Encrypt metadata string for HTTP header transport (used on GET/DELETE requests). */
export function encryptHeaderToken(metaObj, aesSecret, hmacSecret) {
  return Buffer.from(JSON.stringify(encryptEnvelope(metaObj, aesSecret, hmacSecret))).toString('base64');
}

/** Decrypt and verify header metadata token. */
export function decryptHeaderToken(tokenB64, aesSecret, hmacSecret, maxAgeMs = DEFAULT_MAX_AGE_MS) {
  const decoded = JSON.parse(Buffer.from(tokenB64, 'base64').toString('utf8'));
  return decryptEnvelope(decoded, aesSecret, hmacSecret, maxAgeMs);
}
