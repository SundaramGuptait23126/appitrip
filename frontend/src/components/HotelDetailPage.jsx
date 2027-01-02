import { useState } from 'react';
import { formatDateDisplay, formatTime12h } from '../lib/formatters.js';
import { HotelReviewsSection } from './HotelReviewsSection.jsx';
import { DateCalendarPopover } from './StayDatePicker.jsx';

export function HotelDetailPage({
  hotel,
  user,
  checkIn,
  checkOut,
  rooms,
  adults,
  isWishlisted,
  onBack,
  onUpdateDates,
  onToggleWishlist,
  onOpenGallery,
  onBookThisNow,
  onRequireLogin,
  onNotify
}) {
  const [expandedAbout, setExpandedAbout] = useState(false);
  const [roomTier, setRoomTier] = useState('deluxe');
  const [reviewSummary, setReviewSummary] = useState(null);
  const [datePickerMode, setDatePickerMode] = useState(null);

  if (!hotel) return null;

  const roomPhotos = Array.isArray(hotel.room_photos) ? hotel.room_photos : [];
  const sidePhoto1 = roomPhotos[0] || hotel.hotel_photo;
  const sidePhoto2 = roomPhotos[1] || roomPhotos[0] || hotel.hotel_photo;
  const totalPhotoCount = (hotel.hotel_photo ? 1 : 0) + roomPhotos.length;

  const basePrice = Number(hotel.price);
  const selectedPrice = roomTier === 'suite' ? Math.round(basePrice * 1.25) : basePrice;
  const mrpPrice = Math.round(selectedPrice * 1.45);
  const taxes = Math.round(selectedPrice * 0.18);

  const checkInInfo = formatDateDisplay(checkIn);
  const checkOutInfo = formatDateDisplay(checkOut);
  const cityLabel = (hotel.address || '').toLowerCase().includes('goa') ? 'Goa' : 'India';

  return (
    <div className="detail-shell">
      {/* Dark Search Bar Header (matches Screenshot 1) */}
      <div className="detail-top-bar">
        <div className="detail-top-inner">
          <button type="button" className="back-link-light" onClick={onBack}>
            ← Back
          </button>

          <div className="detail-search-pills">
            <div className="dpill wide">
              <small>CITY, AREA OR PROPERTY</small>
              <strong>{hotel.name}</strong>
            </div>

            <div className="dpill-anchor">
              <button
                type="button"
                data-date-trigger="true"
                className={`dpill date-pill ${datePickerMode === 'checkin' ? 'active-pill' : ''}`}
                onClick={() =>
                  setDatePickerMode((prev) => (prev === 'checkin' ? null : 'checkin'))
                }
              >
                <small>CHECK-IN ▾</small>
                <strong>{checkInInfo.shortLabel}</strong>
              </button>
              {datePickerMode === 'checkin' && (
                <DateCalendarPopover
                  openMode="checkin"
                  checkIn={checkIn}
                  checkOut={checkOut}
                  onUpdateDates={onUpdateDates}
                  onModeChange={setDatePickerMode}
                  onClose={() => setDatePickerMode(null)}
                />
              )}
            </div>

            <div className="dpill-anchor">
              <button
                type="button"
                data-date-trigger="true"
                className={`dpill date-pill ${datePickerMode === 'checkout' ? 'active-pill' : ''}`}
                onClick={() =>
                  setDatePickerMode((prev) => (prev === 'checkout' ? null : 'checkout'))
                }
              >
                <small>CHECK-OUT ▾</small>
                <strong>{checkOutInfo.shortLabel}</strong>
              </button>
              {datePickerMode === 'checkout' && (
                <DateCalendarPopover
                  openMode="checkout"
                  checkIn={checkIn}
                  checkOut={checkOut}
                  onUpdateDates={onUpdateDates}
                  onModeChange={setDatePickerMode}
                  onClose={() => setDatePickerMode(null)}
                />
              )}
            </div>

            <div className="dpill">
              <small>ROOMS &amp; GUESTS</small>
              <strong>
                {rooms} Room, {adults} Adults
              </strong>
            </div>

            <button type="button" className="detail-search-btn" onClick={onBack}>
              SEARCH
            </button>
          </div>
        </div>
      </div>

      <div className="detail-container">
        <nav className="breadcrumb-row">
          <button type="button" onClick={onBack}>
            Home
          </button>
          <span>›</span>
          <button type="button" onClick={onBack}>
            Hotels In {cityLabel}
          </button>
          <span>›</span>
          <span className="crumb-current">{hotel.name}</span>
        </nav>

        <section className="detail-main-card">
          <div className="detail-title-row">
            <div>
              <h1>
                {hotel.name} <span className="stars">★★★★☆</span>
              </h1>
              {hotel.address && <p className="detail-address">📍 {hotel.address}</p>}
            </div>

            <button
              type="button"
              className={`wishlist-outline-btn ${isWishlisted ? 'active' : ''}`}
              onClick={() => onToggleWishlist(hotel.id)}
            >
              {isWishlisted ? '♥ Saved in Wishlist' : '♡ Add to Wishlist'}
            </button>
          </div>

          <div className="detail-grid">
            {/* Left Gallery + About Property */}
            <div className="detail-left">
              <div className="detail-gallery-mosaic">
                <div className="mosaic-main" onClick={() => onOpenGallery(hotel)}>
                  {hotel.hotel_photo ? (
                    <img src={hotel.hotel_photo} alt={hotel.name} />
                  ) : (
                    <div className="hotel-cover-placeholder">APPITRIP STAY</div>
                  )}
                  <span className="mosaic-badge">
                    {Math.max(1, totalPhotoCount)} Property &amp; Room Photos →
                  </span>
                </div>

                <div className="mosaic-side">
                  <div className="mosaic-thumb" onClick={() => onOpenGallery(hotel)}>
                    {sidePhoto1 ? (
                      <img src={sidePhoto1} alt={`${hotel.name} room view 1`} />
                    ) : (
                      <div className="hotel-cover-placeholder">ROOM 1</div>
                    )}
                  </div>
                  <div className="mosaic-thumb" onClick={() => onOpenGallery(hotel)}>
                    {sidePhoto2 ? (
                      <img src={sidePhoto2} alt={`${hotel.name} room view 2`} />
                    ) : (
                      <div className="hotel-cover-placeholder">ROOM 2</div>
                    )}
                  </div>
                </div>
              </div>

              <div className="about-property">
                <h3>About Property</h3>
                <p>
                  {expandedAbout
                    ? `${hotel.description || 'Verified stay on AppiTrip with modern rooms and hospitality.'} Located at ${hotel.address || 'prime destination'}. Standard check-in starts at ${formatTime12h(hotel.checkin_time)} and check-out is at ${formatTime12h(hotel.checkout_time)}.`
                    : `${hotel.description || 'Verified stay on AppiTrip offering comfort, quick beach & transit access.'}`}
                  {' '}
                  <button
                    type="button"
                    className="read-more-link"
                    onClick={() => setExpandedAbout((v) => !v)}
                  >
                    {expandedAbout ? 'Show less' : '...Read more'}
                  </button>
                </p>

                <div className="property-highlights-grid">
                  <div>
                    <small>CHECK-IN TIME</small>
                    <strong>{formatTime12h(hotel.checkin_time)}</strong>
                  </div>
                  <div>
                    <small>CHECK-OUT TIME</small>
                    <strong>{formatTime12h(hotel.checkout_time)}</strong>
                  </div>
                  <div>
                    <small>AVAILABILITY</small>
                    <strong>{hotel.stock} Rooms Left</strong>
                  </div>
                </div>
              </div>
            </div>

            {/* Right Room Booking Box + Rating Card */}
            <aside className="detail-right">
              <div className="room-deal-box">
                <div className="room-tier-tabs">
                  <button
                    type="button"
                    className={roomTier === 'deluxe' ? 'active' : ''}
                    onClick={() => setRoomTier('deluxe')}
                  >
                    Deluxe AC Room
                  </button>
                  <button
                    type="button"
                    className={roomTier === 'suite' ? 'active' : ''}
                    onClick={() => setRoomTier('suite')}
                  >
                    Suite + Breakfast
                  </button>
                </div>

                <h4>
                  {roomTier === 'deluxe' ? 'DELUXE DOUBLE AC ROOM' : 'EXECUTIVE SUITE WITH BREAKFAST'}
                </h4>
                <p className="fits-label">Fits {adults} Adults</p>

                <ul className="deal-perks">
                  <li>🕒 Guaranteed Early check-in &amp; Late check-out</li>
                  <li className="green">✓ Free Cancellation before Check-In ({formatTime12h(hotel.checkin_time)})</li>
                  {roomTier === 'suite' && <li className="green">✓ Complimentary Breakfast Included</li>}
                </ul>

                <div className="price-stack">
                  <span className="mrp-strike">₹{mrpPrice.toLocaleString('en-IN')}</span>
                  <span className="per-night-txt">Per Night:</span>
                  <div className="final-price-row">
                    <strong>₹{selectedPrice.toLocaleString('en-IN')}</strong>
                    <span>+ ₹{taxes.toLocaleString('en-IN')} taxes &amp; fees</span>
                  </div>
                </div>

                <button
                  type="button"
                  className="book-this-now-btn"
                  onClick={() =>
                    onBookThisNow({
                      roomType:
                        roomTier === 'deluxe'
                          ? 'DELUXE DOUBLE AC ROOM'
                          : 'EXECUTIVE SUITE WITH BREAKFAST',
                      nightlyPrice: selectedPrice
                    })
                  }
                >
                  BOOK THIS NOW
                </button>

                <div className="more-options-box">
                  <div>
                    <strong>More options available with</strong>
                    <small>Free Cancellation &amp; Meals Included</small>
                  </div>
                  <button
                    type="button"
                    className="view-all-outline"
                    onClick={() => setRoomTier((t) => (t === 'deluxe' ? 'suite' : 'deluxe'))}
                  >
                    VIEW ALL (2)
                  </button>
                </div>
              </div>

              <div className="rating-summary-card">
                <div className="rating-score-badge">
                  {reviewSummary && reviewSummary.totalReviews > 0
                    ? reviewSummary.avgRating.toFixed(1)
                    : 'New'}
                </div>
                <div>
                  <strong className="rating-word">
                    {reviewSummary && reviewSummary.totalReviews > 0
                      ? reviewSummary.avgRating >= 4.5
                        ? 'Excellent'
                        : reviewSummary.avgRating >= 3.5
                          ? 'Very Good'
                          : 'Rated'
                      : 'Guest Ratings'}
                  </strong>
                  <span className="rating-count">
                    {' '}
                    ({reviewSummary?.totalReviews || 0} review{reviewSummary?.totalReviews === 1 ? '' : 's'})
                  </span>
                </div>
                <span className="all-reviews-link">Verified Stays</span>
              </div>
            </aside>
          </div>
        </section>

        <HotelReviewsSection
          hotelId={hotel.id}
          user={user}
          onRequireLogin={onRequireLogin}
          onNotify={onNotify}
          onSummaryChange={setReviewSummary}
        />
      </div>
    </div>
  );
}
