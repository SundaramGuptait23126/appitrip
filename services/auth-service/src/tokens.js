import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';

export function signAccessToken(user) {
  return jwt.sign(
    {
      sub: String(user.id),
      email: user.email,
      name: user.name,
      role: user.role
    },
    process.env.JWT_ACCESS_SECRET,
    { expiresIn: process.env.JWT_ACCESS_EXPIRES || '15m' }
  );
}

export function signRefreshToken(user) {
  const days = Number(process.env.JWT_REFRESH_EXPIRES_DAYS || 7);
  return jwt.sign(
    {
      sub: String(user.id),
      jti: crypto.randomUUID()
    },
    process.env.JWT_REFRESH_SECRET,
    { expiresIn: `${days}d` }
  );
}

export function verifyRefreshToken(token) {
  return jwt.verify(token, process.env.JWT_REFRESH_SECRET);
}

export function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}
