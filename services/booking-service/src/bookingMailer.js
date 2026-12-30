const MAIL_TIMEOUT_MS = 90_000;
const RENDER_KEEPALIVE_MS = 9 * 60 * 1000;

let smtpTransporter = null;
let keepAliveTimer = null;

function getMailBaseUrl() {
  const raw = (process.env.MAIL_SERVICE_URL || process.env.OTP_SERVICE_URL || '')
    .trim()
    .replace(/\/+$/, '');
  return raw || null;
}

function hasSmtpConfig() {
  return Boolean((process.env.SMTP_USER || '').trim() && (process.env.SMTP_PASS || '').trim());
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatAmountInr(amount) {
  return `₹${Number(amount || 0).toLocaleString('en-IN')}`;
}

function buildBookingEmailContent(booking) {
  const guestFullName = `${booking.guest_title || 'Mr'} ${booking.guest_first_name} ${booking.guest_last_name}`.trim();
  const paymentLabel = booking.payment_mode === 'pay_later' ? 'Book @ ₹0 (Pay Later)' : 'Paid Online';
  const amountFormatted = formatAmountInr(booking.total_amount);

  const subject = `Booking Confirmed (${booking.booking_ref}) - ${booking.hotel_name} | AppiTrip`;

  const textBody = [
    `Dear ${booking.guest_email},`,
    `Your hotel booking on AppiTrip is CONFIRMED.`,
    `Booking ID: ${booking.booking_ref}`,
    `Hotel: ${booking.hotel_name}`,
    `Address: ${booking.hotel_address || 'Property address available in My Trips'}`,
    `Guest: ${guestFullName} (${booking.guest_email}, ${booking.guest_phone})`,
    `Stay Details: ${booking.room_type} | ${booking.rooms} Room(s), ${booking.adults} Adult(s), ${booking.nights} Night(s)`,
    `Check-In: ${booking.check_in} (${booking.checkin_time || '14:00'})`,
    `Check-Out: ${booking.check_out} (${booking.checkout_time || '11:00'})`,
    `Payment Mode: ${paymentLabel}`,
    `Total Amount: ${amountFormatted}`,
    `Best regards,\nThe AppiTrip Bookings Team`
  ].join('\n\n');

  const htmlBody = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; max-width: 580px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 14px; color: #0f172a; background: #ffffff;">
      <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid #e2e8f0; padding-bottom: 14px; margin-bottom: 18px;">
        <h2 style="margin: 0; color: #008cff;">AppiTrip Booking Voucher</h2>
        <span style="display: inline-block; background: #dcfce7; color: #166534; font-weight: 700; font-size: 12px; padding: 4px 10px; border-radius: 999px;">CONFIRMED</span>
      </div>
      <p style="margin: 0 0 12px; font-size: 14px;">Dear <strong>${escapeHtml(booking.guest_email)}</strong>,</p>
      <p style="margin: 0 0 16px; color: #475569; font-size: 14px;">Your hotel stay is confirmed! Here are your booking details:</p>
      <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 16px; margin-bottom: 16px;">
        <div style="font-size: 12px; font-weight: 700; color: #0369a1; margin-bottom: 6px;">BOOKING ID: ${escapeHtml(booking.booking_ref)}</div>
        <div style="font-size: 18px; font-weight: 800; color: #0f172a; margin-bottom: 4px;">${escapeHtml(booking.hotel_name)}</div>
        <div style="font-size: 13px; color: #475569; margin-bottom: 14px;">${escapeHtml(booking.hotel_address || '')}</div>
        <table style="width: 100%; border-collapse: collapse; font-size: 13px;">
          <tr><td style="padding: 5px 0; color: #64748b;">Guest</td><td style="padding: 5px 0; font-weight: 600;">${escapeHtml(guestFullName)}</td></tr>
          <tr><td style="padding: 5px 0; color: #64748b;">Phone</td><td style="padding: 5px 0;">${escapeHtml(booking.guest_phone)}</td></tr>
          <tr><td style="padding: 5px 0; color: #64748b;">Room</td><td style="padding: 5px 0;">${escapeHtml(booking.room_type)} (${Number(booking.rooms)} Room, ${Number(booking.adults)} Adults, ${Number(booking.nights)} Night)</td></tr>
          <tr><td style="padding: 5px 0; color: #64748b;">Check-In</td><td style="padding: 5px 0; font-weight: 600;">${escapeHtml(booking.check_in)} (${escapeHtml(booking.checkin_time)})</td></tr>
          <tr><td style="padding: 5px 0; color: #64748b;">Check-Out</td><td style="padding: 5px 0; font-weight: 600;">${escapeHtml(booking.check_out)} (${escapeHtml(booking.checkout_time)})</td></tr>
          <tr><td style="padding: 5px 0; color: #64748b;">Payment</td><td style="padding: 5px 0;">${escapeHtml(paymentLabel)}</td></tr>
          <tr><td style="padding: 8px 0 0; color: #0f172a; font-weight: 700;">Total Amount</td><td style="padding: 8px 0 0; color: #0369a1; font-size: 16px; font-weight: 800;">${escapeHtml(amountFormatted)}</td></tr>
        </table>
      </div>
      <p style="margin: 0; font-size: 12px; color: #64748b;">You can also view this voucher anytime in <strong>My Trips</strong> on AppiTrip.</p>
    </div>
  `.trim();

  return { subject, textBody, htmlBody };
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

async function sendViaSmtp({ recipientEmail, subject, textBody, htmlBody }) {
  const transporter = await getSmtpTransporter();
  if (!transporter) return false;
  const from = (process.env.SMTP_FROM || `AppiTrip Bookings <${process.env.SMTP_USER.trim()}>`).trim();

  await transporter.sendMail({
    from,
    to: recipientEmail,
    subject,
    text: textBody,
    html: htmlBody
  });
  return true;
}

async function sendViaRenderMail({ baseUrl, recipientEmail, subject, textBody, htmlBody }) {
  const res = await fetch(`${baseUrl}/api/mail/send`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      recipientEmail,
      subject,
      body: textBody,
      htmlBody
    }),
    signal: AbortSignal.timeout(MAIL_TIMEOUT_MS)
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    if (res.status === 404 || res.status === 405) {
      throw new Error('Render /api/mail/send endpoint not deployed yet');
    }
    throw new Error(`Mail service returned HTTP ${res.status}: ${errText.slice(0, 160)}`);
  }
}

async function sendSingleConfirmation({ recipientEmail, subject, textBody, htmlBody }) {
  const baseUrl = getMailBaseUrl();

  if (hasSmtpConfig()) {
    try {
      await sendViaSmtp({ recipientEmail, subject, textBody, htmlBody });
      return;
    } catch (err) {
      console.warn('[booking-service] SMTP booking mail failed, trying Render fallback:', err.message);
      if (!baseUrl) throw err;
    }
  }

  if (!baseUrl) {
    throw new Error('Neither MAIL_SERVICE_URL nor SMTP_USER/SMTP_PASS is configured');
  }

  await sendViaRenderMail({ baseUrl, recipientEmail, subject, textBody, htmlBody });
}

/** Pre-warm SMTP or Render mail service so confirmation mails send promptly. */
export function warmUpMailService() {
  if (hasSmtpConfig()) {
    getSmtpTransporter()
      .then((t) => t?.verify())
      .then(() => console.log('[booking-service] SMTP booking mailer ready'))
      .catch((err) => console.warn('[booking-service] SMTP pre-warm skipped:', err.message));
  }

  const baseUrl = getMailBaseUrl();
  if (!baseUrl) return;

  fetch(`${baseUrl}/`, { method: 'GET', signal: AbortSignal.timeout(70_000) })
    .then((res) => {
      if (res.ok) console.log('[booking-service] Render mail service warmed up');
    })
    .catch(() => {});

  if (!keepAliveTimer) {
    keepAliveTimer = setInterval(() => {
      fetch(`${baseUrl}/`, { method: 'GET', signal: AbortSignal.timeout(60_000) }).catch(() => {});
    }, RENDER_KEEPALIVE_MS);
    keepAliveTimer.unref();
  }
}

/** Send booking confirmation voucher email to guest (and logged-in user if different). */
export async function dispatchBookingConfirmation(booking, accountEmail = '') {
  const recipients = Array.from(
    new Set(
      [booking.guest_email, accountEmail]
        .map((email) => String(email || '').trim().toLowerCase())
        .filter((email) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    )
  );
  if (recipients.length === 0) return;

  const { subject, textBody, htmlBody } = buildBookingEmailContent(booking);

  for (const recipientEmail of recipients) {
    await sendSingleConfirmation({ recipientEmail, subject, textBody, htmlBody });
  }

  console.log(`[booking-service] confirmation email sent for ${booking.booking_ref} (${recipients.join(', ')})`);
}
