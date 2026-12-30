import crypto from 'node:crypto';
import {
  delEncryptedCache,
  getEncryptedCache,
  setEncryptedCache
} from '../../shared/redisCipher.js';
import { getPool } from './db.js';

const OTP_MAX_ATTEMPTS = 5;
const RENDER_TIMEOUT_MS = 90_000;
const RENDER_KEEPALIVE_MS = 9 * 60 * 1000;
const ALLOWED_PURPOSES = new Map([
  ['register', 'AppiTrip Account Sign Up Verification'],
  ['login', 'AppiTrip Login Verification']
]);

let smtpTransporter = null;
let keepAliveTimer = null;

function getOtpTtlSeconds() {
  const val = Number(process.env.OTP_TTL_SECONDS || 300);
  return Number.isFinite(val) && val >= 60 ? Math.min(val, 900) : 300;
}

function getResendCooldownMs() {
  const val = Number(process.env.OTP_RESEND_COOLDOWN_SECONDS || 30);
  return (Number.isFinite(val) && val >= 5 ? Math.min(val, 300) : 30) * 1000;
}

function getOtpBaseUrl() {
  const raw = (process.env.OTP_SERVICE_URL || '').trim().replace(/\/+$/, '');
  return raw || null;
}

function hasSmtpConfig() {
  return Boolean((process.env.SMTP_USER || '').trim() && (process.env.SMTP_PASS || '').trim());
}

function hashOtp(purpose, email, otpCode) {
  const secret = process.env.INTERNAL_SERVICE_SECRET || process.env.JWT_ACCESS_SECRET || '';
  return crypto.createHmac('sha256', secret).update(`${purpose}:${email}:${otpCode}`).digest('hex');
}

function cacheKey(purpose, email) {
  return `auth:otp:${purpose}:${email}`;
}

async function readOtpRecord(purpose, email) {
  const ttlSeconds = getOtpTtlSeconds();
  const cached = await getEncryptedCache(cacheKey(purpose, email), ttlSeconds);
  if (cached && typeof cached.expiresAt === 'number') {
    return cached;
  }

  const pool = getPool();
  const [rows] = await pool.execute(
    'SELECT otp_hash, attempts, expires_at, last_sent_at FROM email_otps WHERE purpose = ? AND email = ? LIMIT 1',
    [purpose, email]
  );
  if (rows.length === 0) return null;

  return {
    hash: rows[0].otp_hash,
    attempts: Number(rows[0].attempts || 0),
    expiresAt: Number(rows[0].expires_at),
    lastSentAt: Number(rows[0].last_sent_at)
  };
}

async function saveOtpRecord(purpose, email, record) {
  const ttlSeconds = getOtpTtlSeconds();
  const pool = getPool();
  await pool.execute(
    `INSERT INTO email_otps (purpose, email, otp_hash, attempts, expires_at, last_sent_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE
       otp_hash = VALUES(otp_hash),
       attempts = VALUES(attempts),
       expires_at = VALUES(expires_at),
       last_sent_at = VALUES(last_sent_at)`,
    [purpose, email, record.hash, record.attempts, record.expiresAt, record.lastSentAt]
  );
  await setEncryptedCache(cacheKey(purpose, email), record, ttlSeconds);
}

async function clearOtpRecord(purpose, email) {
  const pool = getPool();
  await pool.execute('DELETE FROM email_otps WHERE purpose = ? AND email = ?', [purpose, email]);
  await delEncryptedCache(cacheKey(purpose, email));
}

async function getSmtpTransporter() {
  if (!hasSmtpConfig()) return null;
  if (smtpTransporter) return smtpTransporter;

  const { default: nodemailer } = await import('nodemailer');
  const host = (process.env.SMTP_HOST || 'smtp.gmail.com').trim();
  const port = Number(process.env.SMTP_PORT || 465);

  smtpTransporter = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    pool: true,
    maxConnections: 3,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
    auth: {
      user: process.env.SMTP_USER.trim(),
      pass: process.env.SMTP_PASS.trim()
    }
  });
  return smtpTransporter;
}

async function sendViaSmtp({ email, otpCode, purposeLabel }) {
  const transporter = await getSmtpTransporter();
  if (!transporter) return false;

  const from = (process.env.SMTP_FROM || `AppiTrip Security <${process.env.SMTP_USER.trim()}>`).trim();
  const ttlMin = Math.round(getOtpTtlSeconds() / 60);

  await transporter.sendMail({
    from,
    to: email,
    subject: `Your AppiTrip Verification Code: ${otpCode}`,
    text:
      `Hello,\n\n` +
      `Use the verification code below for ${purposeLabel}:\n\n` +
      `  ${otpCode}\n\n` +
      `This OTP expires in ${ttlMin} minutes. Do not share it with anyone.\n\n` +
      `Regards,\nAppiTrip Security Team`,
    html: `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px; color: #0f172a;">
        <h2 style="margin: 0 0 8px; color: #008cff;">AppiTrip Verification</h2>
        <p style="margin: 0 0 18px; color: #475569; font-size: 14px;">${purposeLabel}</p>
        <div style="background: #f1f5f9; border-radius: 8px; padding: 16px; text-align: center; font-size: 28px; font-weight: 800; letter-spacing: 6px; color: #0f172a;">
          ${otpCode}
        </div>
        <p style="margin: 18px 0 0; color: #64748b; font-size: 13px;">
          This code expires in <strong>${ttlMin} minutes</strong>. Never share this OTP with anyone.
        </p>
      </div>
    `
  });
  return true;
}

async function sendViaRender({ baseUrl, email, otpCode, purposeLabel }) {
  // Prefer /api/slm/send-mail because it bypasses Render's secondary DB connect wait
  const fastRes = await fetch(`${baseUrl}/api/slm/send-mail`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      recipientEmail: email,
      otpCode,
      purpose: purposeLabel,
      appName: 'AppiTrip'
    }),
    signal: AbortSignal.timeout(RENDER_TIMEOUT_MS)
  });

  if (fastRes.ok) {
    return otpCode;
  }

  if (fastRes.status === 404 || fastRes.status === 405) {
    const slmRes = await fetch(`${baseUrl}/api/slm/generate-and-send-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        recipientEmail: email,
        purpose: purposeLabel,
        temperature: 0.4,
        appName: 'AppiTrip'
      }),
      signal: AbortSignal.timeout(RENDER_TIMEOUT_MS)
    });
    if (slmRes.ok) {
      const data = await slmRes.json();
      const code = String(data?.otpCode || '').trim();
      if (/^\d{6}$/.test(code)) return code;
    }
    const slmErr = await slmRes.text().catch(() => '');
    throw buildMailError(`Render OTP endpoint failed (${slmRes.status}): ${slmErr}`);
  }

  const fastErr = await fastRes.text().catch(() => '');
  throw buildMailError(`Render send-mail failed (${fastRes.status}): ${fastErr}`);
}

function buildMailError(details) {
  const err = new Error(details.slice(0, 220));
  if (/token\.json|invalid_grant|oauth/i.test(details)) {
    err.clientMessage =
      'Email OTP mail token expired on mail server. Refresh token.json or set Gmail App Password (SMTP_USER/SMTP_PASS).';
  }
  return err;
}

async function dispatchEmailOtp({ email, purposeLabel }) {
  const otpCode = String(crypto.randomInt(100000, 1000000));
  const baseUrl = getOtpBaseUrl();

  if (hasSmtpConfig()) {
    try {
      await sendViaSmtp({ email, otpCode, purposeLabel });
      return otpCode;
    } catch (smtpErr) {
      console.warn('[auth-service] SMTP OTP send failed, checking fallback:', smtpErr.message);
      if (!baseUrl) throw smtpErr;
    }
  }

  if (!baseUrl) {
    const err = new Error('Neither SMTP_USER/SMTP_PASS nor OTP_SERVICE_URL is configured');
    err.clientMessage = 'Email OTP service is not configured on backend';
    throw err;
  }

  return sendViaRender({ baseUrl, email, otpCode, purposeLabel });
}

function pingRenderHealth(baseUrl) {
  return fetch(`${baseUrl}/`, { method: 'GET', signal: AbortSignal.timeout(70_000) });
}

/** Keep Render free-tier OTP dyno and optional Gmail SMTP pool warm while auth-service runs. */
export function warmUpOtpService() {
  if (hasSmtpConfig()) {
    getSmtpTransporter()
      .then((t) => t?.verify())
      .then(() => console.log('[auth-service] Instant Gmail SMTP OTP transport ready'))
      .catch((err) => console.warn('[auth-service] SMTP pre-warm skipped:', err.message));
  }

  const baseUrl = getOtpBaseUrl();
  if (!baseUrl) return;

  pingRenderHealth(baseUrl)
    .then((res) => {
      if (res.ok) console.log('[auth-service] Render Email OTP service warmed up');
    })
    .catch((err) => {
      console.warn('[auth-service] Render OTP warm-up skipped:', err.message);
    });

  if (!keepAliveTimer) {
    keepAliveTimer = setInterval(() => {
      pingRenderHealth(baseUrl).catch(() => {});
    }, RENDER_KEEPALIVE_MS);
    keepAliveTimer.unref();
  }
}

/** Validate purpose/cooldown, send OTP email, and store HMAC-hashed OTP. */
export async function requestEmailOtp({ email, purpose }) {
  const purposeLabel = ALLOWED_PURPOSES.get(purpose);
  if (!purposeLabel) {
    return { status: 400, error: 'Invalid OTP purpose' };
  }

  if (!hasSmtpConfig() && !getOtpBaseUrl()) {
    console.error('[auth-service] Missing SMTP_USER/SMTP_PASS and OTP_SERVICE_URL in .env');
    return { status: 503, error: 'Email OTP service is not configured on backend' };
  }

  const existing = await readOtpRecord(purpose, email);
  const now = Date.now();
  const cooldownMs = getResendCooldownMs();
  if (existing && existing.expiresAt > now && now - existing.lastSentAt < cooldownMs) {
    const waitSeconds = Math.ceil((cooldownMs - (now - existing.lastSentAt)) / 1000);
    return {
      status: 429,
      error: `Please wait ${waitSeconds}s before requesting a new OTP`,
      retryAfterSeconds: waitSeconds
    };
  }

  const otpCode = await dispatchEmailOtp({ email, purposeLabel });
  const ttlSeconds = getOtpTtlSeconds();
  await saveOtpRecord(purpose, email, {
    hash: hashOtp(purpose, email, otpCode),
    attempts: 0,
    expiresAt: now + ttlSeconds * 1000,
    lastSentAt: now
  });

  return { status: 200, expiresInSeconds: ttlSeconds };
}

/** Verify a user-submitted 6-digit OTP against hashed Redis/MySQL storage. */
export async function verifyEmailOtp({ email, purpose, otp }) {
  const cleanOtp = String(otp || '').trim();
  if (!/^\d{6}$/.test(cleanOtp)) {
    return { ok: false, status: 400, error: 'Please enter a valid 6-digit Email OTP' };
  }

  const record = await readOtpRecord(purpose, email);
  if (!record || record.expiresAt <= Date.now()) {
    await clearOtpRecord(purpose, email);
    return { ok: false, status: 401, error: 'OTP expired or not found. Please request a new OTP' };
  }

  if (record.attempts >= OTP_MAX_ATTEMPTS) {
    await clearOtpRecord(purpose, email);
    return { ok: false, status: 429, error: 'Too many invalid OTP attempts. Please request a new OTP' };
  }

  const expectedBuf = Buffer.from(record.hash, 'utf8');
  const actualBuf = Buffer.from(hashOtp(purpose, email, cleanOtp), 'utf8');
  const matched = expectedBuf.length === actualBuf.length && crypto.timingSafeEqual(expectedBuf, actualBuf);

  if (!matched) {
    const nextAttempts = record.attempts + 1;
    if (nextAttempts >= OTP_MAX_ATTEMPTS) {
      await clearOtpRecord(purpose, email);
      return { ok: false, status: 429, error: 'Too many invalid OTP attempts. Please request a new OTP' };
    }

    const ttlLeft = Math.max(1, Math.ceil((record.expiresAt - Date.now()) / 1000));
    const updated = { ...record, attempts: nextAttempts };
    const pool = getPool();
    await pool.execute(
      'UPDATE email_otps SET attempts = ? WHERE purpose = ? AND email = ?',
      [nextAttempts, purpose, email]
    );
    await setEncryptedCache(cacheKey(purpose, email), updated, ttlLeft);

    const remaining = OTP_MAX_ATTEMPTS - nextAttempts;
    return { ok: false, status: 401, error: `Invalid OTP (${remaining} attempts remaining)` };
  }

  await clearOtpRecord(purpose, email);
  return { ok: true };
}
