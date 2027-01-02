let serverKeyPromise = null;
let sessionPromise = null;
let sessionExpiresAt = 0;
const SESSION_TTL_MS = 10 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 115_000;
const MAX_RESPONSE_AGE_MS = 5 * 60 * 1000;
const RETRY_DELAY_MS = 250;
const IDEMPOTENT_READ_OPS = new Set(['A5', 'P1', 'P2', 'H1', 'H2', 'B2', 'R1', 'R4', 'L1']);

function bytesToBase64(bytes) {
  let binary = '';
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  for (let i = 0; i < arr.length; i += 1) {
    binary += String.fromCharCode(arr[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64) {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function bytesToHex(bytes) {
  let hex = '';
  for (let i = 0; i < bytes.length; i += 1) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

function invalidateSessionKeys() {
  serverKeyPromise = null;
  sessionPromise = null;
  sessionExpiresAt = 0;
}

async function getServerPublicKey() {
  if (!serverKeyPromise) {
    serverKeyPromise = fetch('/api/v1/gw', { method: 'GET', credentials: 'include' })
      .then(async (res) => {
        if (!res.ok) throw new Error('Failed to fetch gateway key');
        const { pubKey } = await res.json();
        return crypto.subtle.importKey(
          'raw',
          base64ToBytes(pubKey),
          { name: 'ECDH', namedCurve: 'P-256' },
          false,
          []
        );
      })
      .catch((err) => {
        serverKeyPromise = null;
        throw err;
      });
  }
  return serverKeyPromise;
}

async function deriveSessionAesKey(serverPubKey) {
  const clientPair = await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits']
  );
  const clientPubRaw = await crypto.subtle.exportKey('raw', clientPair.publicKey);
  const sharedBits = await crypto.subtle.deriveBits(
    { name: 'ECDH', public: serverPubKey },
    clientPair.privateKey,
    256
  );
  const keyDigest = await crypto.subtle.digest('SHA-256', sharedBits);
  const aesKey = await crypto.subtle.importKey('raw', keyDigest, { name: 'AES-GCM' }, false, [
    'encrypt',
    'decrypt'
  ]);
  const clientPubB64 = bytesToBase64(clientPubRaw);
  return {
    aesKey,
    clientPubB64,
    clientPubBytes: new TextEncoder().encode(clientPubB64)
  };
}

async function getSessionAesKey() {
  if (!sessionPromise || Date.now() >= sessionExpiresAt) {
    sessionExpiresAt = Date.now() + SESSION_TTL_MS;
    sessionPromise = (async () => {
      const serverPubKey = await getServerPublicKey();
      return deriveSessionAesKey(serverPubKey);
    })().catch((err) => {
      invalidateSessionKeys();
      throw err;
    });
  }
  return sessionPromise;
}

async function sendEncryptedRequest(op, payload, session) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const nonce = bytesToHex(crypto.getRandomValues(new Uint8Array(16)));
  const encoded = new TextEncoder().encode(
    JSON.stringify({ op, payload, _ts: Date.now(), _nonce: nonce })
  );
  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: session.clientPubBytes },
    session.aesKey,
    encoded
  );

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  let res;
  let envelope;
  try {
    res = await fetch('/api/v1/gw', {
      method: 'POST',
      credentials: 'include',
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        k: session.clientPubB64,
        iv: bytesToBase64(iv),
        d: bytesToBase64(encrypted)
      })
    });
    envelope = await res.json().catch(() => ({}));
  } catch (networkErr) {
    if (networkErr?.name !== 'AbortError') {
      networkErr.isTransportFailure = true;
    }
    throw networkErr;
  } finally {
    clearTimeout(timer);
  }

  if (!res.ok) {
    const err = new Error(envelope.error || 'Encrypted gateway error');
    err.status = res.status;
    err.code = envelope.code;
    err.isCipherTransportError = res.status === 400 || envelope.code === 'CIPHER_RETRY';
    err.isTransportFailure = res.status >= 500;
    throw err;
  }

  const decrypted = await crypto.subtle.decrypt(
    {
      name: 'AES-GCM',
      iv: base64ToBytes(envelope.iv),
      additionalData: session.clientPubBytes
    },
    session.aesKey,
    base64ToBytes(envelope.d)
  );
  const parsed = JSON.parse(new TextDecoder().decode(decrypted));

  if (
    parsed._nonce !== nonce ||
    typeof parsed._ts !== 'number' ||
    Math.abs(Date.now() - parsed._ts) > MAX_RESPONSE_AGE_MS
  ) {
    const err = new Error('Invalid gateway cipher response');
    err.isCipherTransportError = true;
    throw err;
  }

  if (parsed.status >= 400) {
    const err = new Error(parsed.data?.error || 'Request failed');
    err.status = parsed.status;
    err.isTransportFailure = parsed.status >= 500;
    throw err;
  }
  return parsed.data;
}

/**
 * Send all REST operations over one hidden encrypted endpoint (/api/v1/gw)
 * using ECDH P-256 session keys, per-request AES-256-GCM AAD, and nonces.
 */
async function invokeOpaque(op, payload = {}) {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const session = await getSessionAesKey();
    try {
      return await sendEncryptedRequest(op, payload, session);
    } catch (err) {
      if (attempt === 1) throw err;
      if (err.isCipherTransportError) {
        invalidateSessionKeys();
        continue;
      }
      if (IDEMPOTENT_READ_OPS.has(op) && err.isTransportFailure) {
        await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
        continue;
      }
      throw err;
    }
  }
  throw new Error('Encrypted gateway retry exhausted');
}

export const gatewayApi = {
  sendOtp: (payload) => invokeOpaque('A6', payload),
  loginWithOtp: (payload) => invokeOpaque('A7', payload),
  register: (payload) => invokeOpaque('A1', payload),
  login: (payload) => invokeOpaque('A2', payload),
  logout: () => invokeOpaque('A4'),
  me: () => invokeOpaque('A5'),
  listProducts: (params = {}) => invokeOpaque('P1', params),
  getProduct: (id) => invokeOpaque('P2', { id }),
  createProduct: (payload) => invokeOpaque('P3', payload),
  updateProduct: (id, payload) => invokeOpaque('P4', { id, ...payload }),
  deleteProduct: (id) => invokeOpaque('P5', { id }),
  listHotels: (params = {}) => invokeOpaque('H1', params),
  getHotel: (id) => invokeOpaque('H2', { id }),
  createHotel: (payload) => invokeOpaque('H3', payload),
  updateHotel: (id, payload) => invokeOpaque('H4', { id, ...payload }),
  deleteHotel: (id) => invokeOpaque('H5', { id }),
  createBooking: (payload) => invokeOpaque('B1', payload),
  listBookings: (params = {}) => invokeOpaque('B2', params),
  listHotelReviews: (hotelId, params = {}) => invokeOpaque('R1', { hotel_id: hotelId, ...params }),
  submitReview: (payload) => invokeOpaque('R2', payload),
  deleteReview: (id) => invokeOpaque('R3', { id }),
  listMyReviews: (params = {}) => invokeOpaque('R4', params),
  resolvePartner: (slug) => invokeOpaque('L1', { slug })
};
