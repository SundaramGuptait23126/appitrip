import {
  decryptEnvelope,
  decryptHeaderToken,
  encryptEnvelope
} from '../../shared/cipher.js';

const BODY_METHODS = new Set(['POST', 'PUT', 'PATCH']);

/** Decrypt incoming BFF requests and encrypt every gateway response. */
export function gatewayCipherMiddleware(req, res, next) {
  const aesKey = process.env.GATEWAY_AES_KEY;
  const hmacKey = process.env.GATEWAY_HMAC_KEY;

  res.sendEncrypted = (status, data) => {
    const envelope = encryptEnvelope(data, aesKey, hmacKey);
    return res.status(status).json(envelope);
  };

  try {
    const metaToken = req.get('x-cipher-meta');
    if (!metaToken) {
      return res.sendEncrypted(401, { error: 'Missing cipher metadata header' });
    }

    const meta = decryptHeaderToken(metaToken, aesKey, hmacKey);
    const reqPath = req.originalUrl.split('?')[0];
    if (meta.method !== req.method || meta.path !== reqPath) {
      return res.sendEncrypted(403, { error: 'Cipher route binding mismatch' });
    }

    req.cipherMeta = meta;

    if (BODY_METHODS.has(req.method)) {
      req.decryptedBody = decryptEnvelope(req.body, aesKey, hmacKey);
    }

    return next();
  } catch (err) {
    return res.sendEncrypted(401, { error: `Cipher verification failed: ${err.message}` });
  }
}
