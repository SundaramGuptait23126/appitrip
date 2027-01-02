import crypto from 'node:crypto';

const ALGO = 'aes-256-gcm';
const MAX_ENVELOPE_AGE_MS = 5 * 60 * 1000;
const BODY_METHODS = new Set(['POST', 'PUT', 'PATCH']);

function deriveKey32(secret) {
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

function encryptGatewayEnvelope(data, aesSecret, hmacSecret) {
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

function decryptGatewayEnvelope(envelope, aesSecret, hmacSecret) {
  const { iv, tag, ciphertext, sig } = envelope || {};
  if (!iv || !tag || !ciphertext || !sig) {
    throw new Error('Malformed gateway response');
  }
  if (!verifyHmac(hmacSecret, `${iv}.${tag}.${ciphertext}`, sig)) {
    throw new Error('Invalid gateway response signature');
  }
  const key = deriveKey32(aesSecret);
  const decipher = crypto.createDecipheriv(ALGO, key, Buffer.from(iv, 'base64'));
  decipher.setAuthTag(Buffer.from(tag, 'base64'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(ciphertext, 'base64')),
    decipher.final()
  ]).toString('utf8');
  const parsed = JSON.parse(decrypted);
  if (typeof parsed._ts !== 'number' || Math.abs(Date.now() - parsed._ts) > MAX_ENVELOPE_AGE_MS) {
    throw new Error('Expired gateway response');
  }
  return parsed.data;
}

let cachedServerEcdh = null;
const derivedClientKeyCache = new Map();

function getServerEcdh() {
  const privHex = process.env.BFF_ECDH_PRIVATE_KEY;
  if (!privHex) {
    throw new Error('Missing BFF_ECDH_PRIVATE_KEY');
  }
  if (!cachedServerEcdh || cachedServerEcdh.privHex !== privHex) {
    const ecdh = crypto.createECDH('prime256v1');
    ecdh.setPrivateKey(Buffer.from(privHex, 'hex'));
    cachedServerEcdh = {
      privHex,
      ecdh,
      pubKeyB64: ecdh.getPublicKey('base64')
    };
  }
  return cachedServerEcdh;
}

function getClientAesKey(clientPubB64) {
  let aesKey = derivedClientKeyCache.get(clientPubB64);
  if (!aesKey) {
    const { ecdh } = getServerEcdh();
    const shared = ecdh.computeSecret(Buffer.from(clientPubB64, 'base64'));
    aesKey = crypto.createHash('sha256').update(shared).digest();
    if (derivedClientKeyCache.size >= 500) {
      const oldestKey = derivedClientKeyCache.keys().next().value;
      derivedClientKeyCache.delete(oldestKey);
    }
    derivedClientKeyCache.set(clientPubB64, aesKey);
  }
  return aesKey;
}

const seenNonces = new Map();
const MAX_TRACKED_NONCES = 2000;

function consumeClientNonce(nonce, now) {
  for (const [seenKey, seenAt] of seenNonces) {
    if (now - seenAt > MAX_ENVELOPE_AGE_MS) {
      seenNonces.delete(seenKey);
    }
  }
  if (typeof nonce !== 'string' || nonce.length < 16 || nonce.length > 128) {
    throw new Error('Invalid client nonce');
  }
  if (seenNonces.has(nonce)) {
    throw new Error('Replayed client nonce');
  }
  if (seenNonces.size >= MAX_TRACKED_NONCES) {
    const oldestKey = seenNonces.keys().next().value;
    if (oldestKey !== undefined) {
      seenNonces.delete(oldestKey);
    }
  }
  seenNonces.set(nonce, now);
}

function decryptClientPayload(clientPubB64, ivB64, dataB64) {
  const aesKey = getClientAesKey(clientPubB64);

  const raw = Buffer.from(dataB64, 'base64');
  if (raw.length < 17) {
    throw new Error('Ciphertext too short');
  }
  const ciphertext = raw.subarray(0, raw.length - 16);
  const tag = raw.subarray(raw.length - 16);

  const decipher = crypto.createDecipheriv(ALGO, aesKey, Buffer.from(ivB64, 'base64'));
  decipher.setAAD(Buffer.from(clientPubB64, 'utf8'));
  decipher.setAuthTag(tag);
  const plain = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
  const parsed = JSON.parse(plain);

  const now = Date.now();
  if (typeof parsed._ts !== 'number' || Math.abs(now - parsed._ts) > MAX_ENVELOPE_AGE_MS) {
    throw new Error('Expired client envelope');
  }
  consumeClientNonce(parsed._nonce, now);
  return { aesKey, parsed };
}

function encryptClientPayload(aesKey, obj, aad = null) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(ALGO, aesKey, iv);
  if (aad) {
    cipher.setAAD(Buffer.isBuffer(aad) ? aad : Buffer.from(String(aad), 'utf8'));
  }
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(obj), 'utf8'), cipher.final()]);
  const out = Buffer.concat([encrypted, cipher.getAuthTag()]);
  return {
    iv: iv.toString('base64'),
    d: out.toString('base64')
  };
}

function parseCookies(cookieHeader = '') {
  const out = {};
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  }
  return out;
}

function buildAuthCookies(req, accessToken, refreshToken) {
  const proto = req.headers['x-forwarded-proto'] || '';
  const secure = proto === 'https' || process.env.VERCEL === '1' ? '; Secure' : '';
  return [
    `access_token=${encodeURIComponent(accessToken)}; HttpOnly; Path=/api; SameSite=Lax; Max-Age=900${secure}`,
    `refresh_token=${encodeURIComponent(refreshToken)}; HttpOnly; Path=/api/v1/gw; SameSite=Lax; Max-Age=604800${secure}`
  ];
}

function clearAuthCookies(req) {
  const proto = req.headers['x-forwarded-proto'] || '';
  const secure = proto === 'https' || process.env.VERCEL === '1' ? '; Secure' : '';
  return [
    `access_token=; HttpOnly; Path=/api; SameSite=Lax; Max-Age=0${secure}`,
    `refresh_token=; HttpOnly; Path=/api/v1/gw; SameSite=Lax; Max-Age=0${secure}`
  ];
}

function validateId(id) {
  const num = Number(id);
  if (!Number.isInteger(num) || num <= 0) {
    throw new Error('Invalid resource ID');
  }
  return num;
}

function validateSlug(slug) {
  if (!slug || !/^[a-z0-9-]+$/.test(String(slug))) {
    throw new Error('Invalid partner slug');
  }
  return String(slug);
}

function sanitizeListQuery(payload) {
  if (!payload || typeof payload !== 'object') return undefined;
  const query = {};
  for (const key of ['page', 'limit', 'search', 'price', 'rating']) {
    const val = payload[key];
    if (val !== undefined && val !== null && String(val).trim() !== '') {
      query[key] = String(val).trim().slice(0, 120);
    }
  }
  return Object.keys(query).length > 0 ? query : undefined;
}

const OP_ROUTES = {
  A1: { method: 'POST', path: () => '/gw/auth/register', cookieAction: 'set' },
  A2: { method: 'POST', path: () => '/gw/auth/login', cookieAction: 'set' },
  A3: { method: 'POST', path: () => '/gw/auth/refresh', cookieAction: 'set', useRefreshBody: true },
  A4: { method: 'POST', path: () => '/gw/auth/logout', cookieAction: 'clear', useRefreshBody: true },
  A5: { method: 'GET', path: () => '/gw/auth/me', requiresAuth: true },
  A6: { method: 'POST', path: () => '/gw/auth/otp/send', requiresAuth: false },
  A7: { method: 'POST', path: () => '/gw/auth/otp/login', cookieAction: 'set' },
  P1: { method: 'GET', path: () => '/gw/products', requiresAuth: false, extractQuery: sanitizeListQuery },
  P2: { method: 'GET', path: (p) => `/gw/products/${validateId(p?.id)}`, requiresAuth: false },
  P3: { method: 'POST', path: () => '/gw/products', requiresAuth: true },
  P4: { method: 'PUT', path: (p) => `/gw/products/${validateId(p?.id)}`, requiresAuth: true },
  P5: { method: 'DELETE', path: (p) => `/gw/products/${validateId(p?.id)}`, requiresAuth: true },
  H1: { method: 'GET', path: () => '/gw/hotels', requiresAuth: false, extractQuery: sanitizeListQuery },
  H2: { method: 'GET', path: (p) => `/gw/hotels/${validateId(p?.id)}`, requiresAuth: false },
  H3: { method: 'POST', path: () => '/gw/hotels', requiresAuth: true },
  H4: { method: 'PUT', path: (p) => `/gw/hotels/${validateId(p?.id)}`, requiresAuth: true },
  H5: { method: 'DELETE', path: (p) => `/gw/hotels/${validateId(p?.id)}`, requiresAuth: true },
  B1: { method: 'POST', path: () => '/gw/bookings', requiresAuth: true },
  B2: { method: 'GET', path: () => '/gw/bookings', requiresAuth: true, extractQuery: sanitizeListQuery },
  R1: {
    method: 'GET',
    path: (p) => `/gw/reviews/hotel/${validateId(p?.hotel_id)}`,
    requiresAuth: false,
    extractQuery: sanitizeListQuery
  },
  R2: { method: 'POST', path: () => '/gw/reviews', requiresAuth: true },
  R3: { method: 'DELETE', path: (p) => `/gw/reviews/${validateId(p?.id)}`, requiresAuth: true },
  R4: { method: 'GET', path: () => '/gw/reviews/my', requiresAuth: true, extractQuery: sanitizeListQuery },
  L1: { method: 'GET', path: (p) => `/gw/partners/${validateSlug(p?.slug)}`, requiresAuth: false }
};

async function callLaptopGateway({ method, path, query, body, accessToken }) {
  const baseUrl = (process.env.LAPTOP_GATEWAY_URL || '').replace(/\/+$/, '');
  const aesKey = process.env.GATEWAY_AES_KEY;
  const hmacKey = process.env.GATEWAY_HMAC_KEY;

  if (!baseUrl || !aesKey || !hmacKey) {
    throw new Error('Missing server gateway configuration');
  }

  const metaEnvelope = encryptGatewayEnvelope(
    { method, path, ...(query ? { query } : {}), accessToken: accessToken || null },
    aesKey,
    hmacKey
  );
  const metaHeader = Buffer.from(JSON.stringify(metaEnvelope)).toString('base64');

  const headers = {
    'x-cipher-meta': metaHeader
  };
  const fetchOptions = {
    method,
    headers,
    signal: AbortSignal.timeout(115_000)
  };

  if (BODY_METHODS.has(method)) {
    headers['content-type'] = 'application/json';
    fetchOptions.body = JSON.stringify(encryptGatewayEnvelope(body || {}, aesKey, hmacKey));
  }

  const response = await fetch(`${baseUrl}${path}`, fetchOptions);
  const text = await response.text();
  let rawEnvelope;
  try {
    rawEnvelope = JSON.parse(text);
  } catch {
    throw new Error(`Gateway returned non-JSON HTTP ${response.status}`);
  }
  const data = decryptGatewayEnvelope(rawEnvelope, aesKey, hmacKey);
  return { status: response.status, data };
}

async function readJsonBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') return JSON.parse(req.body);
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(chunk);
  }
  const text = Buffer.concat(chunks).toString('utf8');
  return text ? JSON.parse(text) : {};
}

function sendJson(res, status, data, cookies) {
  if (cookies && cookies.length > 0) {
    res.setHeader('Set-Cookie', cookies);
  }
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(data));
}

export default async function handler(req, res) {
  let aesKey = null;
  let clientPubB64 = null;
  let requestNonce = null;

  try {
    if (req.method === 'GET') {
      const { pubKeyB64 } = getServerEcdh();
      return sendJson(res, 200, { pubKey: pubKeyB64 });
    }

    if (req.method !== 'POST') {
      return sendJson(res, 405, { error: 'Method not allowed' });
    }

    const { k, iv, d } = await readJsonBody(req);
    if (!k || !iv || !d) {
      return sendJson(res, 400, { error: 'Missing cipher envelope' });
    }

    clientPubB64 = k;
    const decrypted = decryptClientPayload(k, iv, d);
    aesKey = decrypted.aesKey;
    const { parsed } = decrypted;
    requestNonce = parsed._nonce;

    const route = OP_ROUTES[parsed.op];
    if (!route) {
      return sendJson(
        res,
        200,
        encryptClientPayload(
          aesKey,
          { status: 400, data: { error: 'Invalid operation' }, _nonce: requestNonce, _ts: Date.now() },
          clientPubB64
        )
      );
    }

    const cookies = parseCookies(req.headers.cookie);
    let accessToken = cookies.access_token || '';
    const refreshToken = cookies.refresh_token || '';
    let newCookies = null;

    const targetPath = route.path(parsed.payload);
    const targetQuery = route.extractQuery ? route.extractQuery(parsed.payload) : undefined;
    const upstreamBody = route.useRefreshBody ? { refreshToken } : parsed.payload;

    let result = await callLaptopGateway({
      method: route.method,
      path: targetPath,
      query: targetQuery,
      body: upstreamBody,
      accessToken
    });

    // Transparently rotate expired access token using HttpOnly refresh cookie
    if (route.requiresAuth && result.status === 401 && refreshToken) {
      const refreshed = await callLaptopGateway({
        method: 'POST',
        path: '/gw/auth/refresh',
        body: { refreshToken }
      });

      if (refreshed.status === 200 && refreshed.data?.accessToken && refreshed.data?.refreshToken) {
        accessToken = refreshed.data.accessToken;
        newCookies = buildAuthCookies(req, refreshed.data.accessToken, refreshed.data.refreshToken);
        result = await callLaptopGateway({
          method: route.method,
          path: targetPath,
          query: targetQuery,
          body: upstreamBody,
          accessToken
        });
      } else {
        newCookies = clearAuthCookies(req);
      }
    }

    if (route.cookieAction === 'set' && result.status < 400 && result.data?.accessToken && result.data?.refreshToken) {
      newCookies = buildAuthCookies(req, result.data.accessToken, result.data.refreshToken);
      const { accessToken: _a, refreshToken: _r, ...safeData } = result.data;
      result = { status: result.status, data: safeData };
    } else if (route.cookieAction === 'clear') {
      newCookies = clearAuthCookies(req);
    }

    const encryptedResp = encryptClientPayload(
      aesKey,
      { ...result, _nonce: requestNonce, _ts: Date.now() },
      clientPubB64
    );
    return sendJson(res, 200, encryptedResp, newCookies);
  } catch (err) {
    console.error('[bff/gw] error:', err.message);
    if (aesKey && clientPubB64 && requestNonce) {
      return sendJson(
        res,
        200,
        encryptClientPayload(
          aesKey,
          { status: 502, data: { error: 'Gateway communication error' }, _nonce: requestNonce, _ts: Date.now() },
          clientPubB64
        )
      );
    }
    return sendJson(res, 400, { error: 'Cipher session expired', code: 'CIPHER_RETRY' });
  }
}
