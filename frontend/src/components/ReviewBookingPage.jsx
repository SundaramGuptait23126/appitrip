import { useState } from 'react';
import { gatewayApi } from '../lib/cipherClient.js';
import {
  BOOKING_COUPONS,
  computeNights,
  formatDateDisplay,
  formatTime12h
} from '../lib/formatters.js';

export function ReviewBookingPage({
  hotel,
  roomType,
  nightlyPrice,
  checkIn,
  checkOut,
  rooms,
  adults,
  user,
  onBackToHotel,
  onRequireLogin,
  onBookingConfirmed
}) {
  const [bookingFor, setBookingFor] = useState('myself');
  const [guestTitle, setGuestTitle] = useState('Mr');
  const [firstName, setFirstName] = useState(() => (user?.name ? user.name.split(' ')[0] : ''));
  const [lastName, setLastName] = useState(() =>
    user?.name ? user.name.split(' ').slice(1).join(' ') : ''
  );
  const [guestEmail, setGuestEmail] = useState(user?.email || '');
  const [guestPhone, setGuestPhone] = useState('');
  const [gstEnabled, setGstEnabled] = useState(false);
  const [gstNumber, setGstNumber] = useState('');

  const [tripSecure, setTripSecure] = useState('yes');
  const [paymentMode, setPaymentMode] = useState('pay_now');
  const [agreed, setAgreed] = useState(true);

  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState('APPISMARTSAVING');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [confirmedBooking, setConfirmedBooking] = useState(null);

  if (!hotel) return null;

  const nights = computeNights(checkIn, checkOut);
  const checkInInfo = formatDateDisplay(checkIn);
  const checkOutInfo = formatDateDisplay(checkOut);

  const basePrice = Number(nightlyPrice || hotel.price) * nights * rooms;
  const taxes = Math.round(basePrice * 0.18);
  const secureFee = tripSecure === 'yes' ? 59 * adults * nights : 0;

  const activeCouponObj = BOOKING_COUPONS.find((c) => c.code === appliedCoupon);
  let discount = 0;
  if (activeCouponObj) {
    discount = Math.min(activeCouponObj.flat, Math.floor(basePrice * 0.5));
  } else if (appliedCoupon === 'APPITRIP') {
    discount = Math.round(basePrice * 0.12);
  }

  const totalPayNow = Math.max(1, basePrice + taxes + secureFee - discount);
  const totalPayLater = totalPayNow + 23;
  const payableAmount = paymentMode === 'pay_later' ? totalPayLater : totalPayNow;
  const rewardPoints = Math.max(10, Math.round((basePrice - discount) * 0.1));

  function handleApplyManualCoupon(e) {
    e.preventDefault();
    const code = couponInput.trim().toUpperCase();
    if (!code) return;
    const valid = BOOKING_COUPONS.find((c) => c.code === code) || code === 'APPITRIP';
    if (!valid) {
      setError('Invalid coupon code. Try APPISMARTSAVING or APPIDEAL.');
      return;
    }
    setError('');
    setAppliedCoupon(code);
    setCouponInput('');
  }

  async function handlePayNow(e) {
    e.preventDefault();
    setError('');

    if (!user) {
      onRequireLogin();
      return;
    }
    if (!firstName.trim() || !lastName.trim() || !guestEmail.trim() || !guestPhone.trim()) {
      setError('Please enter Guest First Name, Last Name, Email, and Mobile Number.');
      return;
    }
    if (!agreed) {
      setError('Please accept the User Agreement & Cancellation Policies to proceed.');
      return;
    }

    setSubmitting(true);
    try {
      const data = await gatewayApi.createBooking({
        hotel_id: hotel.id,
        room_type: roomType,
        check_in: checkIn,
        check_out: checkOut,
        rooms,
        adults,
        guest_title: guestTitle,
        guest_first_name: firstName,
        guest_last_name: lastName,
        guest_email: guestEmail,
        guest_phone: guestPhone,
        coupon_code: appliedCoupon,
        trip_secure: tripSecure === 'yes',
        payment_mode: paymentMode
      });
      setConfirmedBooking(data.booking);
      onBookingConfirmed(data.booking);
    } catch (err) {
      setError(err.message || 'Booking could not be completed');
    } finally {
      setSubmitting(false);
    }
  }

  if (confirmedBooking) {
    return (
      <div className="review-shell">
        <div className="review-top-header">
          <div className="review-top-inner">
            <h1>Booking Confirmed!</h1>
          </div>
        </div>
        <div className="review-container">
          <div className="voucher-card">
            <div className="voucher-check">✓</div>
            <span className="voucher-ref">BOOKING ID: {confirmedBooking.booking_ref}</span>
            <h2>{confirmedBooking.hotel_name}</h2>
            <p className="hotel-address">📍 {confirmedBooking.hotel_address}</p>
            <div className="voucher-grid">
              <div>
                <small>GUEST</small>
                <strong>
                  {confirmedBooking.guest_title} {confirmedBooking.guest_first_name}{' '}
                  {confirmedBooking.guest_last_name}
                </strong>
              </div>
              <div>
                <small>CHECK-IN</small>
                <strong>
                  {checkInInfo.shortLabel} ({formatTime12h(confirmedBooking.checkin_time)})
                </strong>
              </div>
              <div>
                <small>CHECK-OUT</small>
                <strong>
                  {checkOutInfo.shortLabel} ({formatTime12h(confirmedBooking.checkout_time)})
                </strong>
              </div>
              <div>
                <small>TOTAL AMOUNT</small>
                <strong>₹{Number(confirmedBooking.total_amount).toLocaleString('en-IN')}</strong>
              </div>
            </div>
            <div className="voucher-actions">
              <button type="button" className="primary-pill" onClick={onBackToHotel}>
                ← Back to Hotel
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="review-shell">
      <div className="review-top-header">
        <div className="review-top-inner">
          <button type="button" className="back-link-light" onClick={onBackToHotel}>
            ← Back to Hotel
          </button>
          <h1>Review your Booking</h1>
        </div>
      </div>

      <form onSubmit={handlePayNow} className="review-container">
        {error && <div className="toast-banner error">{error}</div>}

        <div className="review-layout">
          {/* Left Column */}
          <div className="review-main">
            {/* 1. Hotel Summary Card (Screenshot 2) */}
            <section className="review-card">
              <div className="review-hotel-top">
                <div>
                  <h2>
                    {hotel.name} <span className="stars">★★★★☆</span>{' '}
                    <span className="couple-tag">Couple Friendly</span>
                  </h2>
                  <p className="review-address">{hotel.address || 'Goa, India'}</p>
                </div>
                {hotel.hotel_photo && (
                  <img className="review-mini-photo" src={hotel.hotel_photo} alt={hotel.name} />
                )}
              </div>

              <div className="review-stay-bar">
                <div>
                  <small>CHECK IN</small>
                  <strong>{checkInInfo.shortLabel}</strong>
                  <span>{formatTime12h(hotel.checkin_time)}</span>
                </div>
                <span className="nights-pill">
                  {nights} NIGHT{nights > 1 ? 'S' : ''}
                </span>
                <div>
                  <small>CHECK OUT</small>
                  <strong>{checkOutInfo.shortLabel}</strong>
                  <span>{formatTime12h(hotel.checkout_time)}</span>
                </div>
                <div className="stay-meta-right">
                  <strong>
                    {nights} Night | {adults} Adults | {rooms} Room
                  </strong>
                </div>
              </div>

              <div className="review-room-info">
                <div className="room-info-head">
                  <h3>{roomType}</h3>
                  <span className="inclusions-tag">Verified Inclusions</span>
                </div>
                <p className="sub-adults">{adults} Adults</p>
                <ul className="review-bullets">
                  <li>Room With Free Cancellation</li>
                  <li>Breakfast / Meals as per selected plan</li>
                  <li>🕒 Guaranteed Early check-in &amp; Late check-out</li>
                </ul>

                <div className="cancel-timeline-box">
                  <p className="cancel-green">
                    ✓ Free Cancellation before {checkInInfo.shortLabel},{' '}
                    {formatTime12h(hotel.checkin_time)}
                  </p>
                  <p className="cancel-note">
                    Book with ₹0 Payment or pay online via AppiTrip Encrypted Gateway.
                  </p>
                  <div className="timeline-bar">
                    <span className="bar-green">100% Refund</span>
                    <span className="bar-amber">Non Refundable</span>
                  </div>
                </div>
              </div>
            </section>

            {/* 2. Important Information Card (Screenshot 3) */}
            <section className="review-card">
              <h3>Important information</h3>
              <div className="rules-pill-box">
                <span className="rules-badge">💖 Couple/Bachelor Rules</span>
                <p>Unmarried couples allowed. Local IDs are allowed</p>
              </div>
              <ul className="rules-list">
                <li>Primary Guest should be at least 18 years of age.</li>
                <li>Groups with only male guests are also allowed at the property.</li>
                <li>Aadhaar, Driving License, Govt. ID and Passport are accepted as ID proof(s).</li>
                <li>Pets are not allowed.</li>
              </ul>
            </section>

            {/* 3. Guest Details Card (Screenshot 3) */}
            <section className="review-card">
              <h3>Guest Details</h3>
              <div className="radio-inline-row">
                <label>
                  <input
                    type="radio"
                    name="bookingFor"
                    checked={bookingFor === 'myself'}
                    onChange={() => setBookingFor('myself')}
                  />
                  Myself
                </label>
                <label>
                  <input
                    type="radio"
                    name="bookingFor"
                    checked={bookingFor === 'someone'}
                    onChange={() => setBookingFor('someone')}
                  />
                  Someone Else
                </label>
              </div>

              <div className="guest-grid">
                <label>
                  <small>TITLE</small>
                  <select value={guestTitle} onChange={(e) => setGuestTitle(e.target.value)}>
                    <option value="Mr">Mr</option>
                    <option value="Ms">Ms</option>
                    <option value="Mrs">Mrs</option>
                  </select>
                </label>
                <label>
                  <small>FIRST NAME</small>
                  <input
                    type="text"
                    required
                    placeholder="First Name"
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                  />
                </label>
                <label>
                  <small>LAST NAME</small>
                  <input
                    type="text"
                    required
                    placeholder="Last Name"
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                  />
                </label>
              </div>

              <div className="guest-grid-2">
                <label>
                  <small>EMAIL ADDRESS (Booking voucher will be sent here)</small>
                  <input
                    type="email"
                    required
                    placeholder="you@example.com"
                    value={guestEmail}
                    onChange={(e) => setGuestEmail(e.target.value)}
                  />
                </label>
                <label>
                  <small>MOBILE NUMBER (+91)</small>
                  <input
                    type="tel"
                    required
                    placeholder="+91 Contact Number"
                    value={guestPhone}
                    onChange={(e) => setGuestPhone(e.target.value)}
                  />
                </label>
              </div>

              <label className="gst-check">
                <input
                  type="checkbox"
                  checked={gstEnabled}
                  onChange={(e) => setGstEnabled(e.target.checked)}
                />
                <span>Enter GST Details (Optional)</span>
              </label>

              {gstEnabled && (
                <input
                  type="text"
                  className="gst-input"
                  placeholder="Enter 15-digit GSTIN"
                  value={gstNumber}
                  onChange={(e) => setGstNumber(e.target.value)}
                />
              )}
            </section>

            {/* 4. Trip Secure (Screenshot 4) */}
            <section className="review-card">
              <h3>Trip Secure Protection</h3>
              <div className="secure-benefits">
                <span>🛡 OPD Expenses: Rs 25,000</span>
                <span>🔄 Refund on Hotel Cancellation: Rs 10,000</span>
                <span>⚕ Personal Accident: Rs 10,00,000</span>
              </div>
              <p className="secure-rate">
                <strong>₹59</strong> per person per night{' '}
                <small>(18% GST Included | Non-Refundable)</small>
              </p>

              <div className="secure-options">
                <label className={`pay-option-box ${tripSecure === 'yes' ? 'selected' : ''}`}>
                  <input
                    type="radio"
                    name="tripSecure"
                    checked={tripSecure === 'yes'}
                    onChange={() => setTripSecure('yes')}
                  />
                  <span>Yes, secure my trip.</span>
                </label>
                <label className={`pay-option-box ${tripSecure === 'no' ? 'selected' : ''}`}>
                  <input
                    type="radio"
                    name="tripSecure"
                    checked={tripSecure === 'no'}
                    onChange={() => setTripSecure('no')}
                  />
                  <span>No, I will book without trip secure.</span>
                </label>
              </div>
            </section>

            {/* 5. Payment Options & PAY NOW (Screenshot 4) */}
            <section className="review-card">
              <h3>Payment Options</h3>
              <div className="payment-options-stack">
                <label className={`pay-option-box spread ${paymentMode === 'pay_now' ? 'selected' : ''}`}>
                  <div>
                    <input
                      type="radio"
                      name="paymentMode"
                      checked={paymentMode === 'pay_now'}
                      onChange={() => setPaymentMode('pay_now')}
                    />
                    <div>
                      <strong>
                        Pay Full Amount Now and <span className="save-green">save ₹23</span>
                      </strong>
                      <small>Cancel for free any time before Check-In</small>
                    </div>
                  </div>
                  <strong className="pay-amt">₹{totalPayNow.toLocaleString('en-IN')}</strong>
                </label>

                <label className={`pay-option-box spread ${paymentMode === 'pay_later' ? 'selected' : ''}`}>
                  <div>
                    <input
                      type="radio"
                      name="paymentMode"
                      checked={paymentMode === 'pay_later'}
                      onChange={() => setPaymentMode('pay_later')}
                    />
                    <div>
                      <strong>Pay later before Check-In</strong>
                      <small>Book @ ₹0 now and pay later using any paymode</small>
                    </div>
                  </div>
                  <strong className="pay-amt">₹{totalPayLater.toLocaleString('en-IN')}</strong>
                </label>
              </div>
            </section>

            <section className="review-card agree-row">
              <label className="gst-check">
                <input
                  type="checkbox"
                  checked={agreed}
                  onChange={(e) => setAgreed(e.target.checked)}
                />
                <span>
                  By proceeding, I agree to AppiTrip&apos;s{' '}
                  <a href="#agreement" onClick={(e) => e.preventDefault()}>
                    User Agreement
                  </a>
                  ,{' '}
                  <a href="#terms" onClick={(e) => e.preventDefault()}>
                    Terms of Service
                  </a>{' '}
                  and{' '}
                  <a href="#cancel" onClick={(e) => e.preventDefault()}>
                    Cancellation &amp; Property Booking Policies
                  </a>
                  .
                </span>
              </label>
            </section>

            <button type="submit" disabled={submitting} className="pay-now-btn">
              {submitting ? 'CONFIRMING BOOKING...' : user ? 'PAY NOW' : 'LOGIN & PAY NOW'}
            </button>
          </div>

          {/* Right Sticky Price Summary & Coupons Sidebar (Screenshots 2 & 3) */}
          <aside className="review-sidebar">
            <div className="review-card rewards-card">
              <div className="rewards-title">◎ AppiCircle Rewards</div>
              <div className="rewards-earn-box">
                <strong>Earn {rewardPoints} points</strong>
                <small>
                  Points earned are worth 10% of property price after discount. 1 Point = 1 INR.
                </small>
              </div>
            </div>

            <div className="review-card price-summary-card">
              <h3>Price Summary</h3>
              <div className="sum-row">
                <span>
                  Room Price ({nights} Night × {rooms} Room)
                </span>
                <span>₹{basePrice.toLocaleString('en-IN')}</span>
              </div>
              <div className="sum-row">
                <span>Taxes &amp; Service Fees</span>
                <span>₹{taxes.toLocaleString('en-IN')}</span>
              </div>
              {secureFee > 0 && (
                <div className="sum-row">
                  <span>Trip Secure</span>
                  <span>₹{secureFee.toLocaleString('en-IN')}</span>
                </div>
              )}
              {discount > 0 && (
                <div className="sum-row discount">
                  <span>Coupon ({appliedCoupon})</span>
                  <span>- ₹{discount.toLocaleString('en-IN')}</span>
                </div>
              )}
              {paymentMode === 'pay_later' && (
                <div className="sum-row">
                  <span>Pay Later Convenience</span>
                  <span>₹23</span>
                </div>
              )}
              <div className="sum-row total">
                <strong>Total Amount to be paid</strong>
                <strong>₹{payableAmount.toLocaleString('en-IN')}</strong>
              </div>
            </div>

            <div className="review-card coupons-card">
              <h3>Coupon Codes</h3>
              <div className="coupon-input-row">
                <input
                  type="text"
                  placeholder="Have A Coupon Code?"
                  value={couponInput}
                  onChange={(e) => setCouponInput(e.target.value)}
                />
                <button type="button" onClick={handleApplyManualCoupon}>
                  APPLY
                </button>
              </div>

              <div className="coupons-list">
                {BOOKING_COUPONS.map((c) => {
                  const active = appliedCoupon === c.code;
                  return (
                    <div key={c.code} className={`coupon-item ${active ? 'applied' : ''}`}>
                      <div className="coupon-top">
                        <strong>{c.code}</strong>
                        <span className="coupon-amt">{c.badge}</span>
                      </div>
                      <p>{c.label}</p>
                      <button
                        type="button"
                        className="coupon-toggle"
                        onClick={() => setAppliedCoupon(active ? '' : c.code)}
                      >
                        {active ? 'Remove' : 'Apply'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          </aside>
        </div>
      </form>
    </div>
  );
}
