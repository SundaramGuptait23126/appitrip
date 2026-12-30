import crypto from 'node:crypto';

/** Constant-time verification that an internal call came from the API Gateway. */
export function requireInternalSecret(expectedSecret) {
  return (req, res, next) => {
    const provided = req.get('x-internal-secret') || '';
    const a = Buffer.from(expectedSecret || '', 'utf8');
    const b = Buffer.from(provided, 'utf8');
    if (!expectedSecret || a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return res.status(403).json({ error: 'Forbidden: gateway verification failed' });
    }
    next();
  };
}
