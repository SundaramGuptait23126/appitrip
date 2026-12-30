import jwt from 'jsonwebtoken';

function attachDecodedUser(req, token) {
  const decoded = jwt.verify(token, process.env.JWT_ACCESS_SECRET);
  req.user = {
    id: decoded.sub,
    email: decoded.email,
    name: decoded.name,
    role: decoded.role
  };
}

/** Verify Access JWT passed inside the encrypted gateway metadata. */
export function requireJwt(req, res, next) {
  const token = req.cipherMeta?.accessToken;
  if (!token) {
    return res.sendEncrypted(401, { error: 'Unauthorized: missing access token' });
  }

  try {
    attachDecodedUser(req, token);
    return next();
  } catch {
    return res.sendEncrypted(401, { error: 'Unauthorized: invalid or expired access token' });
  }
}

/** Attach req.user when a valid Access JWT is present without blocking anonymous callers. */
export function optionalJwt(req, _res, next) {
  const token = req.cipherMeta?.accessToken;
  if (!token) return next();

  try {
    attachDecodedUser(req, token);
  } catch {
    // Public routes gracefully treat expired/invalid optional tokens as anonymous
  }
  return next();
}
