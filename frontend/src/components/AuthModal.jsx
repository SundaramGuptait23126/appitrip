import { useEffect, useState } from 'react';
import { gatewayApi } from '../lib/cipherClient.js';

export function AuthModal({ open, onClose, onAuthenticated }) {
  const [mode, setMode] = useState('login');
  const [loginMethod, setLoginMethod] = useState('password');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [otp, setOtp] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [info, setInfo] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const timer = setTimeout(() => setCooldown((prev) => Math.max(0, prev - 1)), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  if (!open) return null;

  const isOtpFlow = mode === 'register' || loginMethod === 'otp';
  const cleanEmail = email.trim();
  const hasValidEmail = cleanEmail.length > 3 && cleanEmail.includes('@');
  const hasValidOtp = /^\d{6}$/.test(otp.trim());

  const isReady = (() => {
    if (mode === 'login' && loginMethod === 'password') {
      return hasValidEmail && password.length >= 8;
    }
    if (mode === 'login' && loginMethod === 'otp') {
      return otpSent ? hasValidEmail && hasValidOtp : hasValidEmail;
    }
    const baseValid = name.trim().length >= 2 && hasValidEmail && password.length >= 8;
    return otpSent ? baseValid && hasValidOtp : baseValid;
  })();

  function resetOtpState() {
    setOtp('');
    setOtpSent(false);
    setCooldown(0);
    setInfo('');
    setError('');
  }

  async function dispatchOtp(purpose) {
    setError('');
    setInfo('');
    setBusy(true);
    try {
      await gatewayApi.sendOtp({ email: cleanEmail, purpose });
      setOtpSent(true);
      setOtp('');
      setCooldown(30);
      setInfo(`6-digit OTP sent to ${cleanEmail} (valid 5 min). Check Inbox/Spam.`);
    } catch (err) {
      setError(err.message || 'Could not send Email OTP');
    } finally {
      setBusy(false);
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (!isReady || busy) return;

    if (isOtpFlow && !otpSent) {
      await dispatchOtp(mode === 'register' ? 'register' : 'login');
      return;
    }

    setError('');
    setBusy(true);
    try {
      let data;
      if (mode === 'login' && loginMethod === 'password') {
        data = await gatewayApi.login({ email: cleanEmail, password });
      } else if (mode === 'login' && loginMethod === 'otp') {
        data = await gatewayApi.loginWithOtp({ email: cleanEmail, otp: otp.trim() });
      } else {
        data = await gatewayApi.register({
          name: name.trim(),
          email: cleanEmail,
          password,
          otp: otp.trim()
        });
      }

      setName('');
      setEmail('');
      setPassword('');
      resetOtpState();
      onAuthenticated(data.user);
      onClose();
    } catch (err) {
      setError(err.message || 'Authentication failed');
    } finally {
      setBusy(false);
    }
  }

  function submitLabel() {
    if (busy) {
      return isOtpFlow && !otpSent ? 'Sending OTP...' : 'Verifying...';
    }
    if (mode === 'login' && loginMethod === 'password') return 'Continue';
    if (!otpSent) return mode === 'register' ? 'Send Email OTP' : 'Send Login OTP';
    return mode === 'register' ? 'Verify OTP & Create Account' : 'Verify & Login';
  }

  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true">
      <div className="auth-modal" onClick={(e) => e.stopPropagation()}>
        <aside className="auth-benefits">
          <p className="benefits-kicker">UNLOCK THESE BENEFITS</p>

          <div className="benefit-row">
            <div className="benefit-icon coin">₹</div>
            <div>
              <h4>Earn AppiCash</h4>
              <p>Earn 100 AppiCash on Sign Up &amp; Cashback on Bookings</p>
            </div>
          </div>

          <div className="benefit-row">
            <div className="benefit-icon tribe">★</div>
            <div>
              <h4>AppiTribe Loyalty</h4>
              <p>Extra Discounts, Free Seat Selection etc.</p>
            </div>
          </div>

          <div className="benefit-row">
            <div className="benefit-icon gift">🎁</div>
            <div>
              <h4>Exclusive Offers</h4>
              <p>Daily Steal Deals &amp; Special Discounts</p>
            </div>
          </div>

          <div className="coupon-box">
            <strong>FLAT 12% OFF*</strong>
            <span>on your first Flight booking</span>
            <p className="coupon-code">Use Coupon : APPITRIP</p>
          </div>
        </aside>

        <section className="auth-panel">
          <button type="button" className="modal-close" onClick={onClose} aria-label="Close">
            ×
          </button>

          <h2>Login/Signup</h2>

          <div className="auth-mode-switch">
            <button
              type="button"
              className={mode === 'login' ? 'active' : ''}
              onClick={() => {
                setMode('login');
                resetOtpState();
              }}
            >
              Login
            </button>
            <button
              type="button"
              className={mode === 'register' ? 'active' : ''}
              onClick={() => {
                setMode('register');
                resetOtpState();
              }}
            >
              Sign Up
            </button>
          </div>

          {mode === 'login' && (
            <div className="auth-login-method">
              <button
                type="button"
                className={loginMethod === 'password' ? 'active' : ''}
                onClick={() => {
                  setLoginMethod('password');
                  resetOtpState();
                }}
              >
                Password
              </button>
              <button
                type="button"
                className={loginMethod === 'otp' ? 'active' : ''}
                onClick={() => {
                  setLoginMethod('otp');
                  resetOtpState();
                }}
              >
                Email OTP
              </button>
            </div>
          )}

          {error && <div className="modal-error">{error}</div>}
          {info && <div className="modal-info">{info}</div>}

          <form onSubmit={handleSubmit} className="auth-form">
            {mode === 'register' && (
              <div className="floating-field">
                <label htmlFor="auth-name">Full Name</label>
                <input
                  id="auth-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Enter your full name"
                />
              </div>
            )}

            <div className="floating-field">
              <label htmlFor="auth-email">Enter your Email Address</label>
              <input
                id="auth-email"
                type="email"
                required
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (otpSent) resetOtpState();
                }}
                placeholder="you@example.com"
              />
            </div>

            {(mode === 'register' || loginMethod === 'password') && (
              <div className="floating-field">
                <label htmlFor="auth-password">Password (min 8 chars)</label>
                <input
                  id="auth-password"
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                />
              </div>
            )}

            {isOtpFlow && otpSent && (
              <>
                <div className="floating-field">
                  <label htmlFor="auth-otp">6-Digit Email OTP</label>
                  <input
                    id="auth-otp"
                    className="otp-input"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    required
                    value={otp}
                    onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="Enter 6-digit code"
                  />
                </div>
                <div className="otp-actions-row">
                  <span>Didn&apos;t get the email?</span>
                  <button
                    type="button"
                    className="otp-resend-btn"
                    disabled={cooldown > 0 || busy}
                    onClick={() => dispatchOtp(mode === 'register' ? 'register' : 'login')}
                  >
                    {cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend OTP'}
                  </button>
                </div>
              </>
            )}

            <button
              type="submit"
              disabled={!isReady || busy}
              className={`continue-btn ${isReady ? 'ready' : ''}`}
            >
              {submitLabel()}
            </button>
          </form>

          <p className="auth-legal">
            By proceeding, you agree to AppiTrip&apos;s{' '}
            <a href="#privacy" onClick={(e) => e.preventDefault()}>
              Privacy Policy
            </a>
            ,{' '}
            <a href="#agreement" onClick={(e) => e.preventDefault()}>
              User Agreement
            </a>{' '}
            and{' '}
            <a href="#terms" onClick={(e) => e.preventDefault()}>
              Terms of Service
            </a>
          </p>
        </section>
      </div>
    </div>
  );
}
