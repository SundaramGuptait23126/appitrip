import { useEffect, useMemo, useRef, useState } from 'react';
import { AuthModal } from './components/AuthModal.jsx';
import { AppiTripLogo, CategoryIcon } from './components/CategoryIcon.jsx';
import { HotelDetailPage } from './components/HotelDetailPage.jsx';
import { HotelRegistrationModal } from './components/HotelRegistrationModal.jsx';
import { ReviewBookingPage } from './components/ReviewBookingPage.jsx';
import {
  CATEGORIES,
  DESTINATIONS,
  FLAGSHIP_HOTELS,
  OFFERS,
  OFFER_TABS,
  TRENDING_SEARCHES
} from './data/travelData.js';
import { gatewayApi } from './lib/cipherClient.js';
import { formatDateDisplay, formatTime12h } from './lib/formatters.js';

const PRICE_BUCKETS = [
  { id: 'all', label: '₹0-₹1500, ₹1500-₹2500,...' },
  { id: 'budget', label: '₹0 - ₹2,500' },
  { id: 'mid', label: '₹2,501 - ₹6,000' },
  { id: 'luxury', label: '₹6,000+' }
];

export default function App() {
  const [user, setUser] = useState(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  const [activeCategory, setActiveCategory] = useState('hotels');
  const [stayType, setStayType] = useState('upto4');
  const [cityQuery, setCityQuery] = useState('Goa, India');
  const [checkIn, setCheckIn] = useState('2026-12-27');
  const [checkOut, setCheckOut] = useState('2026-12-28');
  const [rooms, setRooms] = useState(1);
  const [adults, setAdults] = useState(2);
  const [guestPopup, setGuestPopup] = useState(false);
  const [priceBucket, setPriceBucket] = useState('all');

  const [offerTab, setOfferTab] = useState('Hotels');
  const [products, setProducts] = useState([]);
  const [appliedSearch, setAppliedSearch] = useState('');
  const [loadingDeals, setLoadingDeals] = useState(true);
  const [toast, setToast] = useState({ type: '', text: '' });

  const [wishlistIds, setWishlistIds] = useState([]);
  const [bookedTrips, setBookedTrips] = useState([]);
  const [myTripsOpen, setMyTripsOpen] = useState(false);
  const [hotelModalOpen, setHotelModalOpen] = useState(false);
  const [editingHotel, setEditingHotel] = useState(null);
  const [pendingAdminAction, setPendingAdminAction] = useState(false);
  const [galleryHotel, setGalleryHotel] = useState(null);
  const [view, setView] = useState('home');
  const [selectedHotel, setSelectedHotel] = useState(null);
  const [selectedRoomOption, setSelectedRoomOption] = useState({
    roomType: 'DELUXE DOUBLE AC ROOM',
    nightlyPrice: 0
  });

  const dealsSectionRef = useRef(null);

  function showNotice(type, text) {
    setToast({ type, text });
    setTimeout(() => {
      setToast((prev) => (prev.text === text ? { type: '', text: '' } : prev));
    }, 4000);
  }

  async function fetchBackendDeals() {
    setLoadingDeals(true);
    try {
      const data = await gatewayApi.listHotels();
      setProducts(data.hotels || []);
    } catch (err) {
      showNotice('error', err.message || 'Could not load hotels');
    } finally {
      setLoadingDeals(false);
    }
  }

  async function fetchMyBookings() {
    try {
      const data = await gatewayApi.listBookings();
      setBookedTrips(data.bookings || []);
    } catch {
      setBookedTrips([]);
    }
  }

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 260);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const me = await gatewayApi.me();
        setUser(me.user);
        await fetchMyBookings();
      } catch {
        setUser(null);
      }
      await fetchBackendDeals();
    })();
  }, []);

  const currentCategory = useMemo(
    () => CATEGORIES.find((c) => c.id === activeCategory) || CATEGORIES[1],
    [activeCategory]
  );

  const filteredOffers = useMemo(() => {
    if (offerTab === 'All Offers') return OFFERS;
    const matches = OFFERS.filter((o) => o.category === offerTab);
    return matches.length > 0 ? matches : OFFERS;
  }, [offerTab]);

  const filteredDeals = useMemo(() => {
    const term = appliedSearch.trim().toLowerCase().split(',')[0].trim();
    return products.filter((item) => {
      const price = Number(item.price);
      if (priceBucket === 'budget' && price > 2500) return false;
      if (priceBucket === 'mid' && (price <= 2500 || price > 6000)) return false;
      if (priceBucket === 'luxury' && price <= 6000) return false;
      if (!term || term === 'all') return true;
      const hay = `${item.name} ${item.address || ''} ${item.description || ''}`.toLowerCase();
      return hay.includes(term);
    });
  }, [products, appliedSearch, priceBucket]);

  const checkInInfo = formatDateDisplay(checkIn);
  const checkOutInfo = formatDateDisplay(checkOut);

  async function handleSearch() {
    await fetchBackendDeals();
    setAppliedSearch(cityQuery);
    dealsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  async function handleLogout() {
    try {
      await gatewayApi.logout();
    } finally {
      setUser(null);
      setBookedTrips([]);
      setMyTripsOpen(false);
      setHotelModalOpen(false);
      setEditingHotel(null);
      showNotice('success', 'Logged out from AppiTrip');
    }
  }

  function openHotelDetail(hotel) {
    setSelectedHotel(hotel);
    setView('hotel-detail');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function handleOpenHotelForm(hotelToEdit = null) {
    if (!user) {
      setPendingAdminAction(true);
      setAuthModalOpen(true);
      return;
    }
    if (user.role !== 'admin') {
      showNotice('error', 'Only Admin account can register or edit hotels');
      return;
    }
    setEditingHotel(hotelToEdit);
    setHotelModalOpen(true);
  }

  function toggleWishlist(id) {
    if (!user) {
      setAuthModalOpen(true);
      return;
    }
    setWishlistIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  async function handleDeleteListing(id) {
    try {
      await gatewayApi.deleteHotel(id);
      showNotice('success', 'Hotel removed');
      await fetchBackendDeals();
    } catch (err) {
      showNotice('error', err.message || 'Delete failed');
    }
  }

  async function handleCategorySelect(catId) {
    setActiveCategory(catId);
    if (catId !== 'trains') return;

    const popup = window.open('', '_blank');
    if (popup) popup.opener = null;

    try {
      const { url } = await gatewayApi.resolvePartner('trains');
      if (!url || !url.startsWith('https://')) {
        throw new Error('Invalid redirect URL');
      }
      if (popup && !popup.closed) {
        popup.location.replace(url);
      } else {
        window.open(url, '_blank', 'noopener,noreferrer');
      }
    } catch (err) {
      if (popup && !popup.closed) popup.close();
      showNotice('error', err.message || 'Unable to open Trains portal');
    }
  }

  return (
    <div className="appitrip-page">
      {view === 'hotel-detail' && selectedHotel ? (
        <HotelDetailPage
          hotel={selectedHotel}
          checkIn={checkIn}
          checkOut={checkOut}
          rooms={rooms}
          adults={adults}
          isWishlisted={wishlistIds.includes(selectedHotel.id)}
          onBack={() => setView('home')}
          onUpdateDates={(newIn, newOut) => {
            setCheckIn(newIn);
            setCheckOut(newOut);
          }}
          onToggleWishlist={toggleWishlist}
          onOpenGallery={(h) => setGalleryHotel(h)}
          onBookThisNow={(opt) => {
            setSelectedRoomOption(opt);
            setView('review-booking');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
        />
      ) : view === 'review-booking' && selectedHotel ? (
        <ReviewBookingPage
          hotel={selectedHotel}
          roomType={selectedRoomOption.roomType}
          nightlyPrice={selectedRoomOption.nightlyPrice}
          checkIn={checkIn}
          checkOut={checkOut}
          rooms={rooms}
          adults={adults}
          user={user}
          onBackToHotel={() => {
            setView('hotel-detail');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          onRequireLogin={() => setAuthModalOpen(true)}
          onBookingConfirmed={(booking) => {
            setBookedTrips((prev) => [booking, ...prev]);
            showNotice('success', `Booking ${booking.booking_ref} confirmed!`);
          }}
        />
      ) : (
        <>
      {/* Sticky Compact Header (matches Screenshot 2 on scroll) */}
      <div className={`sticky-nav ${scrolled ? 'visible' : ''}`}>
        <div className="sticky-inner">
          <a href="#top" className="logo-link">
            <AppiTripLogo dark />
          </a>

          <div className="sticky-cats">
            {CATEGORIES.slice(0, 8).map((cat) => (
              <button
                key={cat.id}
                type="button"
                className={`sticky-cat-btn ${activeCategory === cat.id ? 'active' : ''}`}
                onClick={() => handleCategorySelect(cat.id)}
              >
                <CategoryIcon id={cat.id} active={activeCategory === cat.id} />
                <span>{cat.label}</span>
              </button>
            ))}
          </div>

          <div className="sticky-actions">
            <span className="mini-stat">♥ Wishlist ({wishlistIds.length})</span>
            {user ? (
              <button type="button" className="account-pill green" onClick={handleLogout}>
                <span className="avatar-dot">{user.name[0]?.toUpperCase()}</span>
                <span>{user.name.split(' ')[0]} • Logout</span>
              </button>
            ) : (
              <button type="button" className="account-pill green" onClick={() => setAuthModalOpen(true)}>
                <span className="avatar-dot">AT</span>
                <span>Login or Create Account</span>
              </button>
            )}
            <div className="locale-mini">
              <small>Currency</small>
              <strong>INR ▾</strong>
            </div>
          </div>
        </div>
      </div>

      {/* Scenic Hero Header (matches Screenshot 1) */}
      <header id="top" className="hero-banner">
        <div className="hero-scenery" aria-hidden="true" />

        <nav className="top-nav">
          <a href="#top" className="logo-link">
            <AppiTripLogo />
          </a>

          <div className="nav-utilities">
            <button type="button" className="util-link" onClick={() => handleOpenHotelForm(null)}>
              <span className="util-badge gold">🏠</span>
              <span>
                <strong>{user?.role === 'admin' ? 'Register Hotel' : 'Admin Hotel Portal'}</strong>
                <small>{user?.role === 'admin' ? 'Add hotel & rooms' : 'Admin login required'}</small>
              </span>
            </button>

            <button
              type="button"
              className="util-link"
              onClick={() => showNotice('success', 'AppiTrip Biz corporate rates unlocked on login')}
            >
              <span className="util-badge pink">appi</span>
              <span>
                <strong>Introducing AppiBiz</strong>
                <small>Business Travel Solution</small>
              </span>
            </button>

            <button
              type="button"
              className="util-link"
              onClick={() => {
                if (!user) {
                  setAuthModalOpen(true);
                  return;
                }
                fetchMyBookings();
                setMyTripsOpen(true);
              }}
            >
              <span className="util-badge">🧳</span>
              <span>
                <strong>My Trips ({bookedTrips.length})</strong>
                <small>Manage your bookings</small>
              </span>
            </button>

            <button
              type="button"
              className="util-link"
              onClick={() =>
                user
                  ? showNotice('success', `${wishlistIds.length} stay(s) saved in Wishlist`)
                  : setAuthModalOpen(true)
              }
            >
              <span className="util-badge heart">♥</span>
              <span>
                <strong>Wishlist ({wishlistIds.length})</strong>
                <small>Save favourites</small>
              </span>
            </button>

            {user ? (
              <div className="login-cta logged-in">
                <span className="cta-circle">{user.name[0]?.toUpperCase()}</span>
                <span>Hi, {user.name.split(' ')[0]}</span>
                <button type="button" className="logout-chip" onClick={handleLogout}>
                  Logout
                </button>
              </div>
            ) : (
              <button type="button" className="login-cta" onClick={() => setAuthModalOpen(true)}>
                <span className="cta-circle">at</span>
                <span>Login or Create Account ▾</span>
              </button>
            )}

            <div className="lang-pill">🇮🇳 INR | English ▾</div>
          </div>
        </nav>

        {/* Floating Category Bar + Main Search Widget */}
        <div className="search-wrapper">
          <div className="category-strip">
            {CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                className={`cat-tab ${activeCategory === cat.id ? 'active' : ''}`}
                onClick={() => handleCategorySelect(cat.id)}
              >
                <CategoryIcon id={cat.id} active={activeCategory === cat.id} />
                <span>{cat.label}</span>
              </button>
            ))}
          </div>

          <div className="search-card">
            <div className="search-meta-row">
              <div className="radio-group">
                <label className={stayType === 'upto4' ? 'selected' : ''}>
                  <input
                    type="radio"
                    name="stayType"
                    checked={stayType === 'upto4'}
                    onChange={() => setStayType('upto4')}
                  />
                  Upto 4 Rooms
                </label>
                <label className={stayType === 'group' ? 'selected' : ''}>
                  <input
                    type="radio"
                    name="stayType"
                    checked={stayType === 'group'}
                    onChange={() => setStayType('group')}
                  />
                  Group Deals
                </label>
                <label className={stayType === 'hourly' ? 'selected' : ''}>
                  <input
                    type="radio"
                    name="stayType"
                    checked={stayType === 'hourly'}
                    onChange={() => setStayType('hourly')}
                  />
                  Hourly stays <span className="new-tag">new</span>
                </label>
              </div>

              <span className="search-subtitle">{currentCategory.subtitle}</span>
            </div>

            <div className="search-grid">
              <div className="search-cell wide">
                <span className="cell-label">City, Property Name Or Location</span>
                <input
                  type="text"
                  className="city-input"
                  value={cityQuery}
                  onChange={(e) => setCityQuery(e.target.value)}
                  placeholder="Enter city or property..."
                />
                <span className="cell-sub">India</span>
              </div>

              <label className="search-cell">
                <span className="cell-label">Check-In ▾</span>
                <div className="date-big">
                  <strong>{checkInInfo.day}</strong> {checkInInfo.monthYear}
                </div>
                <span className="cell-sub">{checkInInfo.weekday}</span>
                <input
                  type="date"
                  className="hidden-date"
                  value={checkIn}
                  onChange={(e) => setCheckIn(e.target.value)}
                />
              </label>

              <label className="search-cell">
                <span className="cell-label">Check-Out ▾</span>
                <div className="date-big">
                  <strong>{checkOutInfo.day}</strong> {checkOutInfo.monthYear}
                </div>
                <span className="cell-sub">{checkOutInfo.weekday}</span>
                <input
                  type="date"
                  className="hidden-date"
                  value={checkOut}
                  onChange={(e) => setCheckOut(e.target.value)}
                />
              </label>

              <div className="search-cell relative" onClick={() => setGuestPopup((v) => !v)}>
                <span className="cell-label">Rooms &amp; Guests ▾</span>
                <div className="date-big">
                  <strong>{rooms}</strong> Room <strong>{adults}</strong> Adults
                </div>
                <span className="cell-sub">AppiTrip Verified</span>

                {guestPopup && (
                  <div className="guest-popover" onClick={(e) => e.stopPropagation()}>
                    <div className="stepper-row">
                      <span>Rooms</span>
                      <div>
                        <button type="button" onClick={() => setRooms((r) => Math.max(1, r - 1))}>
                          -
                        </button>
                        <strong>{rooms}</strong>
                        <button type="button" onClick={() => setRooms((r) => Math.min(4, r + 1))}>
                          +
                        </button>
                      </div>
                    </div>
                    <div className="stepper-row">
                      <span>Adults</span>
                      <div>
                        <button type="button" onClick={() => setAdults((a) => Math.max(1, a - 1))}>
                          -
                        </button>
                        <strong>{adults}</strong>
                        <button type="button" onClick={() => setAdults((a) => Math.min(12, a + 1))}>
                          +
                        </button>
                      </div>
                    </div>
                    <button type="button" className="apply-mini" onClick={() => setGuestPopup(false)}>
                      APPLY
                    </button>
                  </div>
                )}
              </div>

              <div className="search-cell">
                <span className="cell-label">Price Per Night</span>
                <select
                  className="price-select"
                  value={priceBucket}
                  onChange={(e) => setPriceBucket(e.target.value)}
                >
                  {PRICE_BUCKETS.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="trending-row">
              <span>Trending Searches:</span>
              {TRENDING_SEARCHES.map((place) => (
                <button
                  key={place}
                  type="button"
                  className="trend-chip"
                  onClick={() => {
                    setCityQuery(place);
                    setAppliedSearch(place);
                  }}
                >
                  {place}
                </button>
              ))}
              {appliedSearch && (
                <button
                  type="button"
                  className="trend-chip clear"
                  onClick={() => {
                    setCityQuery('');
                    setAppliedSearch('');
                  }}
                >
                  Show All Deals
                </button>
              )}
            </div>

            <button type="button" className="hero-search-btn" onClick={handleSearch}>
              SEARCH
            </button>
          </div>
        </div>
      </header>

      <main className="main-content">
        {toast.text && <div className={`toast-banner ${toast.type}`}>{toast.text}</div>}

        {/* Offers Section (matches Screenshot 1 bottom) */}
        <section className="section-card">
          <div className="offers-header">
            <div className="offers-left">
              <h2>Offers</h2>
              <div className="offer-tabs">
                {OFFER_TABS.map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    className={offerTab === tab ? 'active' : ''}
                    onClick={() => setOfferTab(tab)}
                  >
                    {tab}
                  </button>
                ))}
              </div>
            </div>
            <button
              type="button"
              className="view-all-btn"
              onClick={() => {
                setOfferTab('All Offers');
                setAppliedSearch('');
              }}
            >
              VIEW ALL →
            </button>
          </div>

          <div className="offers-grid">
            {filteredOffers.map((offer) => (
              <article key={offer.id} className="offer-card">
                <div className="offer-thumb" style={{ background: offer.accent }}>
                  <span>{offer.badge}</span>
                </div>
                <div className="offer-body">
                  <span className="tnc">T&amp;C&apos;S APPLY</span>
                  <h3>{offer.title}</h3>
                  <p>{offer.subtitle}</p>
                  <div className="offer-footer">
                    <span className="offer-code">Code: {offer.code}</span>
                    <button
                      type="button"
                      className="book-link"
                      onClick={() => showNotice('success', `Promo code ${offer.code} copied!`)}
                    >
                      BOOK NOW
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </section>

        {/* Flagship Hotel Stores on AppiTrip (matches Screenshot 2) */}
        <section className="flagship-card">
          <div className="flagship-title">
            <h2>Flagship Hotel Stores on AppiTrip</h2>
          </div>
          <div className="flagship-grid">
            {FLAGSHIP_HOTELS.map((brand) => (
              <button
                key={brand.name}
                type="button"
                className="flagship-item"
                style={{ background: brand.gradient }}
                onClick={() => {
                  setCityQuery(brand.location);
                  setAppliedSearch(brand.location);
                  dealsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }}
              >
                <span className="hotel-badge">{brand.tag}</span>
                <strong>{brand.name}</strong>
              </button>
            ))}
          </div>
        </section>

        {/* Live Backend Listings & Partner Property CRUD (MySQL + Encrypted Redis + JWT) */}
        <section ref={dealsSectionRef} className="section-card">
          <div className="deals-header">
            <div>
              <h2>
                AppiTrip Live Stays &amp; Travel Packages
                {appliedSearch ? ` — "${appliedSearch}"` : ''}
              </h2>
              <p className="muted-sub">
                Fetched via encrypted cipher gateway • MySQL &amp; Redis backend
              </p>
            </div>
            <div className="deals-actions">
              <button type="button" className="secondary-pill" onClick={fetchBackendDeals}>
                Refresh Hotels
              </button>
              <button type="button" className="primary-pill" onClick={() => handleOpenHotelForm(null)}>
                {user?.role === 'admin' ? '+ Register Hotel' : 'Admin Register Hotel'}
              </button>
            </div>
          </div>

          {loadingDeals ? (
            <p className="muted-sub">Loading encrypted hotel inventory...</p>
          ) : filteredDeals.length === 0 ? (
            <div className="empty-deals">
              <p>No live hotels matched &quot;{appliedSearch}&quot;.</p>
              <button
                type="button"
                className="secondary-pill"
                onClick={() => {
                  setAppliedSearch('');
                  setPriceBucket('all');
                }}
              >
                Show All Registered Hotels ({products.length})
              </button>
            </div>
          ) : (
            <div className="deals-grid">
              {filteredDeals.map((item) => {
                const isWish = wishlistIds.includes(item.id);
                const isAdmin = user?.role === 'admin';
                const roomPhotos = Array.isArray(item.room_photos) ? item.room_photos : [];
                return (
                  <article
                    key={item.id}
                    className="deal-card clickable"
                    onClick={() => openHotelDetail(item)}
                  >
                    <div className="hotel-cover">
                      {item.hotel_photo ? (
                        <img src={item.hotel_photo} alt={item.name} />
                      ) : (
                        <div className="hotel-cover-placeholder">
                          <span>APPITRIP VERIFIED STAY</span>
                        </div>
                      )}
                      <button
                        type="button"
                        className={`wish-btn overlay ${isWish ? 'active' : ''}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleWishlist(item.id);
                        }}
                        title="Save to Wishlist"
                      >
                        ♥
                      </button>
                      {roomPhotos.length > 0 && (
                        <button
                          type="button"
                          className="rooms-count-pill"
                          onClick={(e) => {
                            e.stopPropagation();
                            setGalleryHotel(item);
                          }}
                        >
                          🛏 {roomPhotos.length} Room Photo{roomPhotos.length > 1 ? 's' : ''}
                        </button>
                      )}
                    </div>

                    <div className="deal-body-pad">
                      <h4>{item.name}</h4>
                      {item.address && <p className="hotel-address">📍 {item.address}</p>}
                      <p className="hotel-timings">
                        🕒 Check-in: <strong>{formatTime12h(item.checkin_time)}</strong> • Check-out:{' '}
                        <strong>{formatTime12h(item.checkout_time)}</strong>
                      </p>
                      <p className="deal-desc">{item.description || 'Verified AppiTrip stay & package'}</p>

                      {roomPhotos.length > 0 && (
                        <div className="mini-room-strip">
                          {roomPhotos.slice(0, 4).map((src, idx) => (
                            <img
                              key={`${item.id}-r-${idx}`}
                              src={src}
                              alt={`${item.name} room ${idx + 1}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                setGalleryHotel(item);
                              }}
                            />
                          ))}
                        </div>
                      )}

                      <div className="deal-footer">
                        <div>
                          <strong className="deal-price">₹{Number(item.price).toLocaleString('en-IN')}</strong>
                          <span className="deal-stock"> / night • {item.stock} rooms</span>
                        </div>
                        <div className="deal-btns">
                          <button
                            type="button"
                            className="book-pill"
                            onClick={(e) => {
                              e.stopPropagation();
                              openHotelDetail(item);
                            }}
                          >
                            View &amp; Book
                          </button>
                          {isAdmin && (
                            <>
                              <button
                                type="button"
                                className="mini-btn"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleOpenHotelForm(item);
                                }}
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                className="mini-btn danger"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleDeleteListing(item.id);
                                }}
                              >
                                Delete
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* Destinations 3x4 Grid (matches Screenshot 2) */}
        <section className="section-card">
          <div className="destinations-grid">
            {DESTINATIONS.map((dest) => (
              <button
                key={dest.city}
                type="button"
                className="dest-item"
                onClick={() => {
                  setCityQuery(`${dest.city}, India`);
                  setAppliedSearch(dest.city);
                  dealsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }}
              >
                <span className="dest-avatar" style={{ background: dest.gradient }}>
                  {dest.city.slice(0, 2).toUpperCase()}
                </span>
                <div>
                  <strong>{dest.city}</strong>
                  <p>{dest.desc}</p>
                </div>
              </button>
            ))}
          </div>
        </section>
      </main>
        </>
      )}

      <AuthModal
        open={authModalOpen}
        onClose={() => {
          setAuthModalOpen(false);
          setPendingAdminAction(false);
        }}
        onAuthenticated={(loggedInUser) => {
          setUser(loggedInUser);
          showNotice('success', `Welcome to AppiTrip, ${loggedInUser.name}!`);
          fetchBackendDeals();
          fetchMyBookings();
          if (pendingAdminAction) {
            setPendingAdminAction(false);
            if (loggedInUser.role === 'admin') {
              setEditingHotel(null);
              setHotelModalOpen(true);
            } else {
              showNotice('error', 'Logged in as User — Admin role required to register hotels');
            }
          }
        }}
      />

      {myTripsOpen && (
        <div className="modal-backdrop" onClick={() => setMyTripsOpen(false)} role="dialog" aria-modal="true">
          <div className="gallery-modal" onClick={(e) => e.stopPropagation()}>
            <div className="hotel-reg-header">
              <div>
                <span className="admin-tag">MY BOOKINGS</span>
                <h2>My Trips on AppiTrip ({bookedTrips.length})</h2>
              </div>
              <button type="button" className="modal-close static" onClick={() => setMyTripsOpen(false)}>
                ×
              </button>
            </div>
            {bookedTrips.length === 0 ? (
              <p className="muted-sub">No confirmed bookings yet. Click any hotel to book your stay!</p>
            ) : (
              <div className="trips-list">
                {bookedTrips.map((b) => (
                  <div key={b.id} className="trip-item-row">
                    <div>
                      <span className="voucher-ref">{b.booking_ref}</span>
                      <h4>{b.hotel_name}</h4>
                      <p className="hotel-address">
                        {b.room_type} • {b.check_in} → {b.check_out} ({b.nights} Night)
                      </p>
                      <small className="muted-sub">
                        Guest: {b.guest_title} {b.guest_first_name} {b.guest_last_name} • {b.guest_phone}
                      </small>
                    </div>
                    <strong className="deal-price">₹{Number(b.total_amount).toLocaleString('en-IN')}</strong>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      <HotelRegistrationModal
        open={hotelModalOpen}
        hotel={editingHotel}
        onClose={() => {
          setHotelModalOpen(false);
          setEditingHotel(null);
        }}
        onSaved={(wasEdit) => {
          showNotice('success', wasEdit ? 'Hotel updated in MySQL & Redis!' : 'Hotel registered on AppiTrip!');
          fetchBackendDeals();
        }}
      />

      {galleryHotel && (
        <div className="modal-backdrop" onClick={() => setGalleryHotel(null)} role="dialog" aria-modal="true">
          <div className="gallery-modal" onClick={(e) => e.stopPropagation()}>
            <div className="hotel-reg-header">
              <div>
                <span className="admin-tag">ROOM GALLERY</span>
                <h2>{galleryHotel.name}</h2>
              </div>
              <button type="button" className="modal-close static" onClick={() => setGalleryHotel(null)}>
                ×
              </button>
            </div>
            <div className="gallery-grid">
              {galleryHotel.hotel_photo && (
                <figure className="gallery-fig">
                  <img src={galleryHotel.hotel_photo} alt={`${galleryHotel.name} exterior`} />
                  <figcaption>Hotel Cover Photo</figcaption>
                </figure>
              )}
              {(galleryHotel.room_photos || []).map((src, idx) => (
                <figure key={idx} className="gallery-fig">
                  <img src={src} alt={`Room ${idx + 1}`} />
                  <figcaption>Room Photo #{idx + 1}</figcaption>
                </figure>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
