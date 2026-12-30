import jwt from 'jsonwebtoken';

/** Verify Access JWT passed inside the encrypted gateway metadata. */
export function requireJwt(req, res, next) {
  const token = req.cipherMeta?.accessToken;
  if (!token) {
    return res.sendEncrypted(401, { error: 'Unauthorized: missing access token' });
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_ACCESS_SECRET);
    req.user = {
      id: decoded.sub,
      email: decoded.email,
      name: decoded.name,
      role: decoded.role
    };
    return next();
  } catch {
    return res.sendEncrypted(401, { error: 'Unauthorized: invalid or expired access token' });
  }
}
