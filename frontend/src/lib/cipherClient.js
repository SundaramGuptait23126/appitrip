let serverKeyPromise = null;
let sessionPromise = null;
let sessionExpiresAt = 0;
const SESSION_TTL_MS = 10 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 115_000;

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
  return { aesKey, clientPubB64: bytesToBase64(clientPubRaw) };
}

async function getSessionAesKey() {
  if (!sessionPromise || Date.now() >= sessionExpiresAt) {
    sessionExpiresAt = Date.now() + SESSION_TTL_MS;
    sessionPromise = (async () => {
      const serverPubKey = await getServerPublicKey();
      return deriveSessionAesKey(serverPubKey);
    })().catch((err) => {
      sessionPromise = null;
      sessionExpiresAt = 0;
      throw err;
    });
  }
  return sessionPromise;
}

/**
 * Send all REST operations over one hidden encrypted endpoint (/api/v1/gw)
 * using cached ECDH P-256 session keys + per-request random IV AES-256-GCM.
 */
async function invokeOpaque(op, payload = {}) {
  const { aesKey, clientPubB64 } = await getSessionAesKey();

  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(JSON.stringify({ op, payload, _ts: Date.now() }));
  const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, aesKey, encoded);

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
        k: clientPubB64,
        iv: bytesToBase64(iv),
        d: bytesToBase64(encrypted)
      })
    });
    envelope = await res.json();
  } finally {
    clearTimeout(timer);
  }

  if (!res.ok) {
    throw new Error(envelope.error || 'Encrypted gateway error');
  }

  const decrypted = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: base64ToBytes(envelope.iv) },
    aesKey,
    base64ToBytes(envelope.d)
  );
  const parsed = JSON.parse(new TextDecoder().decode(decrypted));

  if (parsed.status >= 400) {
    const err = new Error(parsed.data?.error || 'Request failed');
    err.status = parsed.status;
    throw err;
  }
  return parsed.data;
}

export const gatewayApi = {
  sendOtp: (payload) => invokeOpaque('A6', payload),
  loginWithOtp: (payload) => invokeOpaque('A7', payload),
  register: (payload) => invokeOpaque('A1', payload),
  login: (payload) => invokeOpaque('A2', payload),
  logout: () => invokeOpaque('A4'),
  me: () => invokeOpaque('A5'),
  listProducts: (params = {}) => invokeOpaque('P1', params),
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
