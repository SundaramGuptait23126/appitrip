import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { KAFKA_TOPICS, publishKafkaEvent } from '../../shared/kafkaClient.js';
import {
  getEncryptedCache,
  setEncryptedCache
} from '../../shared/redisCipher.js';
import { getPool } from './db.js';
import { requestEmailOtp, verifyEmailOtp } from './otpService.js';
import {
  hashToken,
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken
} from './tokens.js';

const router = Router();

function formatUser(row) {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    createdAt: row.created_at
  };
}

async function issueSessionTokens(pool, user) {
  const accessToken = signAccessToken(user);
  const refreshToken = signRefreshToken(user);
  const days = Number(process.env.JWT_REFRESH_EXPIRES_DAYS || 7);
  const expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000);

  await pool.execute(
    'INSERT INTO refresh_tokens (user_id, token_hash, expires_at) VALUES (?, ?, ?)',
    [user.id, hashToken(refreshToken), expiresAt]
  );

  return { accessToken, refreshToken };
}

router.post('/otp/send', async (req, res) => {
  try {
    const { email, purpose = 'register' } = req.body || {};
    const cleanEmail = String(email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail) || cleanEmail.length > 191) {
      return res.status(400).json({ error: 'Please enter a valid email address' });
    }

    const cleanPurpose = String(purpose).trim().toLowerCase();
    if (cleanPurpose !== 'register' && cleanPurpose !== 'login') {
      return res.status(400).json({ error: 'Invalid OTP purpose' });
    }

    const pool = getPool();
    const [existing] = await pool.execute('SELECT id FROM users WHERE email = ? LIMIT 1', [cleanEmail]);
    if (cleanPurpose === 'register' && existing.length > 0) {
      return res.status(409).json({ error: 'Email is already registered. Please login instead.' });
    }
    if (cleanPurpose === 'login' && existing.length === 0) {
      return res.status(404).json({ error: 'No account found with this email. Please Sign Up first.' });
    }

    const result = await requestEmailOtp({ email: cleanEmail, purpose: cleanPurpose });
    if (result.error) {
      return res.status(result.status || 400).json({
        error: result.error,
        ...(result.retryAfterSeconds ? { retryAfterSeconds: result.retryAfterSeconds } : {})
      });
    }

    publishKafkaEvent({
      clientId: 'auth-service',
      topic: KAFKA_TOPICS.AUTH,
      key: cleanEmail,
      eventType: 'OTP_REQUESTED',
      data: { email: cleanEmail, purpose: cleanPurpose }
    }).catch(() => {});

    return res.json({
      ok: true,
      expiresInSeconds: result.expiresInSeconds,
      message: 'Verification OTP sent to your email'
    });
  } catch (err) {
    console.error('[auth-service] send otp error:', err.message);
    return res.status(502).json({
      error: err.clientMessage || 'Failed to send verification OTP email. Please try again.'
    });
  }
});

router.post('/register', async (req, res) => {
  try {
    const { name, email, password, otp } = req.body || {};
    if (!name || !email || !password) {
      return res.status(400).json({ error: 'Name, email, and password are required' });
    }
    const cleanEmail = String(email).trim().toLowerCase();
    const cleanName = String(name).trim();
    if (cleanName.length < 2 || cleanName.length > 100) {
      return res.status(400).json({ error: 'Name must be between 2 and 100 characters' });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail) || cleanEmail.length > 191) {
      return res.status(400).json({ error: 'Invalid email address' });
    }
    if (String(password).length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters' });
    }

    const pool = getPool();
    const [existing] = await pool.execute('SELECT id FROM users WHERE email = ? LIMIT 1', [cleanEmail]);
    if (existing.length > 0) {
      return res.status(409).json({ error: 'Email is already registered' });
    }

    const otpCheck = await verifyEmailOtp({ email: cleanEmail, purpose: 'register', otp });
    if (!otpCheck.ok) {
      return res.status(otpCheck.status).json({ error: otpCheck.error });
    }

    const passwordHash = await bcrypt.hash(String(password), 10);
    const [result] = await pool.execute(
      'INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)',
      [cleanName, cleanEmail, passwordHash, 'user']
    );

    const [rows] = await pool.execute(
      'SELECT id, name, email, role, created_at FROM users WHERE id = ? LIMIT 1',
      [result.insertId]
    );
    const user = formatUser(rows[0]);
    const tokens = await issueSessionTokens(pool, user);

    publishKafkaEvent({
      clientId: 'auth-service',
      topic: KAFKA_TOPICS.AUTH,
      key: String(user.id),
      eventType: 'USER_REGISTERED',
      data: { userId: user.id, email: user.email, role: user.role }
    }).catch(() => {});

    return res.status(201).json({ user, ...tokens });
  } catch (err) {
    console.error('[auth-service] register error:', err);
    return res.status(500).json({ error: 'Registration failed' });
  }
});

router.post('/otp/login', async (req, res) => {
  try {
    const { email, otp } = req.body || {};
    const cleanEmail = String(email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return res.status(400).json({ error: 'Please enter a valid email address' });
    }

    const pool = getPool();
    const [rows] = await pool.execute(
      'SELECT id, name, email, role, created_at FROM users WHERE email = ? LIMIT 1',
      [cleanEmail]
    );
    if (rows.length === 0) {
      return res.status(401).json({ error: 'No account found with this email' });
    }

    const otpCheck = await verifyEmailOtp({ email: cleanEmail, purpose: 'login', otp });
    if (!otpCheck.ok) {
      return res.status(otpCheck.status).json({ error: otpCheck.error });
    }

    const user = formatUser(rows[0]);
    const tokens = await issueSessionTokens(pool, user);
    return res.json({ user, ...tokens });
  } catch (err) {
    console.error('[auth-service] otp login error:', err);
    return res.status(500).json({ error: 'OTP login failed' });
  }
});

router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body || {};
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    const cleanEmail = String(email).trim().toLowerCase();
    const pool = getPool();
    const [rows] = await pool.execute(
      'SELECT id, name, email, password_hash, role, created_at FROM users WHERE email = ? LIMIT 1',
      [cleanEmail]
    );
    if (rows.length === 0) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const record = rows[0];
    const valid = await bcrypt.compare(String(password), record.password_hash);
    if (!valid) {
      publishKafkaEvent({
        clientId: 'auth-service',
        topic: KAFKA_TOPICS.AUTH,
        key: cleanEmail,
        eventType: 'LOGIN_FAILED',
        data: { email: cleanEmail, reason: 'invalid_password' }
      }).catch(() => {});
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const user = formatUser(record);
    const tokens = await issueSessionTokens(pool, user);
    publishKafkaEvent({
      clientId: 'auth-service',
      topic: KAFKA_TOPICS.AUTH,
      key: String(user.id),
      eventType: 'LOGIN_SUCCESS',
      data: { userId: user.id, method: 'password' }
    }).catch(() => {});
    return res.json({ user, ...tokens });
  } catch (err) {
    console.error('[auth-service] login error:', err);
    return res.status(500).json({ error: 'Login failed' });
  }
});

router.post('/refresh', async (req, res) => {
  try {
    const { refreshToken } = req.body || {};
    if (!refreshToken) {
      return res.status(401).json({ error: 'Missing refresh token' });
    }

    let decoded;
    try {
      decoded = verifyRefreshToken(refreshToken);
    } catch {
      return res.status(401).json({ error: 'Invalid or expired refresh token' });
    }

    const pool = getPool();
    const tokenHash = hashToken(refreshToken);
    const [tokenRows] = await pool.execute(
      'SELECT id, user_id FROM refresh_tokens WHERE token_hash = ? AND revoked = 0 AND expires_at > NOW() LIMIT 1',
      [tokenHash]
    );
    if (tokenRows.length === 0) {
      return res.status(401).json({ error: 'Refresh token revoked or expired' });
    }

    const [userRows] = await pool.execute(
      'SELECT id, name, email, role, created_at FROM users WHERE id = ? LIMIT 1',
      [decoded.sub]
    );
    if (userRows.length === 0) {
      return res.status(401).json({ error: 'User not found' });
    }

    // Rotate refresh token so stolen old tokens cannot be reused
    await pool.execute('UPDATE refresh_tokens SET revoked = 1 WHERE id = ?', [tokenRows[0].id]);

    const user = formatUser(userRows[0]);
    const tokens = await issueSessionTokens(pool, user);
    return res.json({ user, ...tokens });
  } catch (err) {
    console.error('[auth-service] refresh error:', err);
    return res.status(500).json({ error: 'Token refresh failed' });
  }
});

router.post('/logout', async (req, res) => {
  try {
    const { refreshToken } = req.body || {};
    if (refreshToken) {
      const pool = getPool();
      await pool.execute('UPDATE refresh_tokens SET revoked = 1 WHERE token_hash = ?', [
        hashToken(refreshToken)
      ]);
    }
    return res.json({ ok: true });
  } catch (err) {
    console.error('[auth-service] logout error:', err);
    return res.status(500).json({ error: 'Logout failed' });
  }
});

router.get('/me', async (req, res) => {
  try {
    const userId = Number(req.get('x-user-id'));
    if (!Number.isInteger(userId) || userId <= 0) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const cacheKey = `auth:user:${userId}`;
    const cachedUser = await getEncryptedCache(cacheKey, 300);
    if (cachedUser) {
      return res.json({ user: cachedUser });
    }

    const pool = getPool();
    const [rows] = await pool.execute(
      'SELECT id, name, email, role, created_at FROM users WHERE id = ? LIMIT 1',
      [userId]
    );
    if (rows.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }
    const user = formatUser(rows[0]);
    await setEncryptedCache(cacheKey, user, 300);
    return res.json({ user });
  } catch (err) {
    console.error('[auth-service] me error:', err);
    return res.status(500).json({ error: 'Failed to load profile' });
  }
});

export default router;
