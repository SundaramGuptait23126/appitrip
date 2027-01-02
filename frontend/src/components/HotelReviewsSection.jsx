import { useEffect, useState } from 'react';
import { gatewayApi } from '../lib/cipherClient.js';

const REVIEW_LABELS = {
  5: 'Excellent',
  4: 'Very Good',
  3: 'Good',
  2: 'Fair',
  1: 'Needs Improvement'
};

function renderStars(count) {
  const n = Math.max(0, Math.min(5, Math.round(Number(count) || 0)));
  return '★'.repeat(n) + '☆'.repeat(5 - n);
}

function formatReviewDate(value) {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function HotelReviewsSection({
  hotelId,
  user,
  onRequireLogin,
  onNotify,
  onSummaryChange
}) {
  const [reviews, setReviews] = useState([]);
  const [summary, setSummary] = useState({
    totalReviews: 0,
    avgRating: 0,
    breakdown: { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 }
  });
  const [pagination, setPagination] = useState({
    page: 1,
    limit: 6,
    total: 0,
    totalPages: 1,
    hasNext: false,
    hasPrev: false
  });
  const [ratingFilter, setRatingFilter] = useState('all');
  const [loading, setLoading] = useState(true);

  const [starInput, setStarInput] = useState(5);
  const [hoverStar, setHoverStar] = useState(0);
  const [feedbackInput, setFeedbackInput] = useState('');
  const [myReviewId, setMyReviewId] = useState(null);
  const [canReview, setCanReview] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  async function loadReviews(targetPage = 1, targetRating = ratingFilter) {
    if (!hotelId) return;
    setLoading(true);
    try {
      const data = await gatewayApi.listHotelReviews(hotelId, {
        page: targetPage,
        limit: 6,
        ...(targetRating !== 'all' ? { rating: targetRating } : {})
      });
      setReviews(data.reviews || []);
      setCanReview(Boolean(data.canReview));
      if (data.summary) {
        setSummary(data.summary);
        onSummaryChange?.(data.summary);
      }
      if (data.pagination) {
        setPagination(data.pagination);
      }
      if (data.myReview) {
        setMyReviewId(data.myReview.id);
        setStarInput(data.myReview.rating);
        setFeedbackInput(data.myReview.feedback || '');
      } else {
        setMyReviewId(null);
        setFeedbackInput('');
        setStarInput(5);
      }
    } catch (err) {
      setCanReview(false);
      onNotify?.('error', err.message || 'Could not load hotel reviews');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    setRatingFilter('all');
    loadReviews(1, 'all');
  }, [hotelId, user?.id]);

  async function handleSubmit(e) {
    e.preventDefault();
    if (!user) {
      onNotify?.('error', 'Please login first to check your booking eligibility');
      onRequireLogin?.();
      return;
    }
    if (!canReview) {
      onNotify?.('error', 'Only guests with a completed booking for this hotel can rate and review');
      return;
    }
    const cleanFeedback = feedbackInput.trim();
    if (cleanFeedback.length < 3) {
      onNotify?.('error', 'Please write at least 3 characters in your feedback');
      return;
    }

    setSubmitting(true);
    try {
      await gatewayApi.submitReview({
        hotel_id: hotelId,
        rating: starInput,
        feedback: cleanFeedback,
        reviewer_name: user.name
      });
      onNotify?.('success', myReviewId ? 'Your review was updated!' : 'Thanks for rating this stay!');
      await loadReviews(1, ratingFilter);
    } catch (err) {
      onNotify?.('error', err.message || 'Failed to save review');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete(reviewId) {
    if (!user || !reviewId || submitting) return;
    setSubmitting(true);
    try {
      await gatewayApi.deleteReview(reviewId);
      onNotify?.('success', 'Your review has been removed');
      await loadReviews(1, ratingFilter);
    } catch (err) {
      onNotify?.('error', err.message || 'Failed to delete review');
    } finally {
      setSubmitting(false);
    }
  }

  const activeStars = hoverStar || starInput;
  const totalCount = Math.max(1, summary.totalReviews);

  return (
    <section className="detail-main-card reviews-section-card">
      <div className="reviews-header-row">
        <div>
          <span className="admin-tag">VERIFIED GUEST FEEDBACK</span>
          <h2>Ratings &amp; Guest Reviews ({summary.totalReviews})</h2>
        </div>

        <div className="review-filter-chips">
          {['all', '5', '4', '3', '2', '1'].map((opt) => (
            <button
              key={opt}
              type="button"
              className={`trend-chip ${ratingFilter === opt ? 'active-filter' : ''}`}
              onClick={() => {
                setRatingFilter(opt);
                loadReviews(1, opt);
              }}
            >
              {opt === 'all' ? 'All Stars' : `${opt} ★`}
            </button>
          ))}
        </div>
      </div>

      <div className="reviews-top-grid">
        {/* Left: Average Rating + Star Breakdown */}
        <div className="rating-overview-box">
          <div className="rating-hero-score">
            <strong>{summary.totalReviews > 0 ? summary.avgRating.toFixed(1) : 'New'}</strong>
            <div>
              <div className="star-row-gold">{renderStars(Math.round(summary.avgRating))}</div>
              <small className="muted-sub">
                {summary.totalReviews > 0
                  ? `Based on ${summary.totalReviews} guest review${summary.totalReviews > 1 ? 's' : ''}`
                  : 'No ratings yet — be the first!'}
              </small>
            </div>
          </div>

          <div className="breakdown-bars">
            {[5, 4, 3, 2, 1].map((star) => {
              const count = summary.breakdown?.[star] || 0;
              const pct = summary.totalReviews > 0 ? Math.round((count / totalCount) * 100) : 0;
              return (
                <div key={star} className="breakdown-row">
                  <span>{star} ★</span>
                  <div className="bar-track">
                    <div className="bar-fill" style={{ width: `${pct}%` }} />
                  </div>
                  <small>{count}</small>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right: Verified-Booking-Only Rating & Feedback Composer */}
        {user && canReview ? (
          <form className="review-form-box" onSubmit={handleSubmit}>
            <div className="review-form-head">
              <h3>{myReviewId ? 'Update Your Review' : 'Rate & Review This Hotel'}</h3>
              <span className="auth-link-pill">
                Verified Guest • <strong>{user.name}</strong>
              </span>
            </div>

            <div className="star-picker-row">
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  key={star}
                  type="button"
                  className={`star-pick-btn ${star <= activeStars ? 'lit' : ''}`}
                  onMouseEnter={() => setHoverStar(star)}
                  onMouseLeave={() => setHoverStar(0)}
                  onClick={() => setStarInput(star)}
                  aria-label={`Rate ${star} stars`}
                >
                  ★
                </button>
              ))}
              <span className="star-pick-label">
                {starInput} ★ — {REVIEW_LABELS[starInput]}
              </span>
            </div>

            <textarea
              className="review-textarea"
              rows={3}
              maxLength={1000}
              value={feedbackInput}
              onChange={(e) => setFeedbackInput(e.target.value)}
              placeholder="Share your experience (rooms, location, check-in, cleanliness)..."
            />

            <div className="review-form-actions">
              {myReviewId && (
                <button
                  type="button"
                  className="mini-btn danger"
                  disabled={submitting}
                  onClick={() => handleDelete(myReviewId)}
                >
                  Delete My Review
                </button>
              )}
              <button type="submit" className="primary-pill" disabled={submitting}>
                {submitting ? 'Saving...' : myReviewId ? 'Update Review' : 'Submit Review'}
              </button>
            </div>
          </form>
        ) : (
          <div className="review-form-box review-locked-box">
            <div className="review-form-head">
              <h3>Ratings &amp; Reviews (View Only)</h3>
              <span className="review-locked-badge">✓ Verified Bookings Only</span>
            </div>
            {loading && user ? (
              <p className="review-locked-note">Checking your booking status for this hotel...</p>
            ) : !user ? (
              <>
                <p className="review-locked-note">
                  Only guests who have completed a booking for this hotel can rate or submit a
                  review. All visitors can browse verified ratings and feedback below.
                </p>
                <div className="review-form-actions">
                  <button type="button" className="mini-btn" onClick={() => onRequireLogin?.()}>
                    Login to Verify Booking
                  </button>
                </div>
              </>
            ) : (
              <p className="review-locked-note">
                Signed in as <strong>{user.name}</strong>. Complete a booking at this hotel to
                unlock star ratings and review posting.
              </p>
            )}
          </div>
        )}
      </div>

      {/* Reviews List */}
      <div className="reviews-feed">
        {loading ? (
          <p className="muted-sub">Loading encrypted guest reviews...</p>
        ) : reviews.length === 0 ? (
          <p className="muted-sub">
            {ratingFilter === 'all'
              ? 'No reviews posted for this property yet.'
              : `No ${ratingFilter}-star reviews found for this property.`}
          </p>
        ) : (
          reviews.map((rev) => {
            const isMine = user && Number(rev.user_id) === Number(user.id);
            return (
              <article key={rev.id} className={`review-item-card ${isMine ? 'mine' : ''}`}>
                <div className="review-item-top">
                  <div className="review-author-meta">
                    <span className="review-avatar">{(rev.reviewer_name || 'G')[0]?.toUpperCase()}</span>
                    <div>
                      <strong>
                        {rev.reviewer_name}
                        {isMine && <span className="my-review-tag">Your Review</span>}
                      </strong>
                      <small className="muted-sub">{formatReviewDate(rev.updated_at)}</small>
                    </div>
                  </div>
                  <div className="review-item-right">
                    <span className="review-star-badge">{rev.rating}.0 ★</span>
                    {isMine && (
                      <button
                        type="button"
                        className="mini-btn danger"
                        disabled={submitting}
                        onClick={() => handleDelete(rev.id)}
                      >
                        Delete
                      </button>
                    )}
                  </div>
                </div>
                <p className="review-feedback-text">{rev.feedback}</p>
              </article>
            );
          })
        )}
      </div>

      {pagination.totalPages > 1 && (
        <div className="pagination-bar">
          <span className="page-summary">
            Page {pagination.page} of {pagination.totalPages} ({pagination.total} reviews)
          </span>
          <div className="page-controls">
            <button
              type="button"
              className="page-btn"
              disabled={!pagination.hasPrev}
              onClick={() => loadReviews(pagination.page - 1, ratingFilter)}
            >
              ← Prev
            </button>
            <button
              type="button"
              className="page-btn"
              disabled={!pagination.hasNext}
              onClick={() => loadReviews(pagination.page + 1, ratingFilter)}
            >
              Next →
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
