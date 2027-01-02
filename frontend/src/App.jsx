import { useEffect, useMemo, useRef, useState } from 'react';
import { AuthModal } from './components/AuthModal.jsx';
import { AppiTripLogo, CategoryIcon } from './components/CategoryIcon.jsx';
import { HotelDetailPage } from './components/HotelDetailPage.jsx';
import { HotelRegistrationModal } from './components/HotelRegistrationModal.jsx';
import { ReviewBookingPage } from './components/ReviewBookingPage.jsx';
import { DateCalendarPopover } from './components/StayDatePicker.jsx';
import {
  CATEGORIES,
  DESTINATIONS,
  FARE_CHIPS,
  FLAGSHIP_HOTELS,
  OFFERS,
  OFFER_TABS,
  POPULAR_MOSAIC,
  TRENDING_SEARCHES,
  VACATION_THEMES
} from './data/travelData.js';
import { gatewayApi } from './lib/cipherClient.js';
import { formatDateDisplay, formatTime12h, getDefaultStayDates } from './lib/formatters.js';

const HOTELS_PAGE_SIZE = 12;

function getPageNumbers(currentPage, totalPages) {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  const pages = [1];
  const start = Math.max(2, currentPage - 1);
  const end = Math.min(totalPages - 1, currentPage + 1);
  if (start > 2) pages.push('...');
  for (let p = start; p <= end; p += 1) pages.push(p);
  if (end < totalPages - 1) pages.push('...');
  pages.push(totalPages);
  return pages;
}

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
  const [defaultDates] = useState(() => getDefaultStayDates());
  const [checkIn, setCheckIn] = useState(defaultDates.checkIn);
  const [checkOut, setCheckOut] = useState(defaultDates.checkOut);
  const [datePickerMode, setDatePickerMode] = useState(null);
  const [rooms, setRooms] = useState(1);
  const [adults, setAdults] = useState(2);
  const [guestPopup, setGuestPopup] = useState(false);
  const [priceBucket, setPriceBucket] = useState('all');

  const [offerTab, setOfferTab] = useState('Hotels');
  const [fareChip, setFareChip] = useState('regular');
  const [activeTheme, setActiveTheme] = useState('All Getaways');
  const [products, setProducts] = useState([]);
  const [appliedSearch, setAppliedSearch] = useState('');
  const [hotelPage, setHotelPage] = useState(1);
  const [hotelPagination, setHotelPagination] = useState({
    page: 1,
    limit: HOTELS_PAGE_SIZE,
    total: 0,
    totalPages: 1,
    hasNext: false,
    hasPrev: false
  });
  const [loadingDeals, setLoadingDeals] = useState(true);
  const [showcaseHotels, setShowcaseHotels] = useState([]);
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

  async function fetchBackendDeals(overrides = {}) {
    const targetPage = overrides.page ?? hotelPage;
    const targetSearch = overrides.search !== undefined ? overrides.search : appliedSearch;
    const targetPrice = overrides.price !== undefined ? overrides.price : priceBucket;

    setLoadingDeals(true);
    try {
      const data = await gatewayApi.listHotels({
        page: targetPage,
        limit: HOTELS_PAGE_SIZE,
        search: targetSearch,
        price: targetPrice
      });
      setProducts(data.hotels || []);
      if (data.pagination) {
        setHotelPagination(data.pagination);
        setHotelPage(data.pagination.page);
      } else {
        const count = (data.hotels || []).length;
        setHotelPagination({
          page: 1,
          limit: HOTELS_PAGE_SIZE,
          total: count,
          totalPages: 1,
          hasNext: false,
          hasPrev: false
        });
      }
    } catch (err) {
      showNotice('error', err.message || 'Could not load hotels');
    } finally {
      setLoadingDeals(false);
    }
  }

  function applyCatalogFilter({ search = appliedSearch, price = priceBucket, scroll = false } = {}) {
    setAppliedSearch(search);
    setPriceBucket(price);
    setHotelPage(1);
    fetchBackendDeals({ page: 1, search, price });
    if (scroll) {
      dealsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  function handlePageChange(nextPage) {
    if (nextPage < 1 || nextPage > hotelPagination.totalPages || nextPage === hotelPage) return;
    setHotelPage(nextPage);
    fetchBackendDeals({ page: nextPage });
    dealsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  async function hydrateHotelDetails(hotel, onLoaded) {
    if (!hotel?.id || Array.isArray(hotel.room_photos)) return;
    try {
      const res = await gatewayApi.getHotel(hotel.id);
      if (res?.hotel) onLoaded(res.hotel);
    } catch {
      // Keep lean card snapshot if detail hydration fails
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

  async function fetchShowcaseCatalog() {
    try {
      const [p1, p2] = await Promise.all([
        gatewayApi.listHotels({ page: 1, limit: 50 }),
        gatewayApi.listHotels({ page: 2, limit: 50 })
      ]);
      setShowcaseHotels([...(p1?.hotels || []), ...(p2?.hotels || [])]);
    } catch {
      // Showcase cards fall back to paginated products if full snapshot unavailable
    }
  }

  function findShowcaseHotel(item) {
    const pool = showcaseHotels.length > 0 ? showcaseHotels : products;
    if (item?.preferredMatch) {
      const preferred = item.preferredMatch.toLowerCase();
      const matched = pool.find((h) => String(h.name || '').toLowerCase().includes(preferred));
      if (matched?.hotel_photo) return matched;
    }
    const queryKey = String(item?.city || item?.location || '').toLowerCase();
    if (!queryKey) return null;
    return (
      pool.find(
        (h) => `${h.name || ''} ${h.address || ''}`.toLowerCase().includes(queryKey) && Boolean(h.hotel_photo)
      ) || null
    );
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
      await Promise.all([
        fetchBackendDeals({ page: 1, search: '', price: 'all' }),
        fetchShowcaseCatalog()
      ]);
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

  const filteredMosaic = useMemo(() => {
    if (activeTheme === 'All Getaways') return POPULAR_MOSAIC;
    const matched = POPULAR_MOSAIC.filter((m) => m.theme === activeTheme);
    return matched.length > 0 ? matched : POPULAR_MOSAIC;
  }, [activeTheme]);

  function copyPromoCode(code) {
    navigator.clipboard?.writeText(code).catch(() => {});
    showNotice('success', `Promo code ${code} copied! Apply at checkout.`);
  }

  const checkInInfo = formatDateDisplay(checkIn);
  const checkOutInfo = formatDateDisplay(checkOut);

  async function handleSearch() {
    applyCatalogFilter({ search: cityQuery, price: priceBucket, scroll: true });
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
    hydrateHotelDetails(hotel, (fullHotel) => {
      setSelectedHotel((curr) => (curr?.id === fullHotel.id ? fullHotel : curr));
    });
  }

  function openHotelGallery(hotel) {
    setGalleryHotel(hotel);
    hydrateHotelDetails(hotel, (fullHotel) => {
      setGalleryHotel((curr) => (curr?.id === fullHotel.id ? fullHotel : curr));
    });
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
    if (hotelToEdit) {
      hydrateHotelDetails(hotelToEdit, (fullHotel) => {
        setEditingHotel((curr) => (curr?.id === fullHotel.id ? fullHotel : curr));
      });
    }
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

  const PARTNER_CATEGORIES = new Set(['trains', 'buses']);

  async function handleCategorySelect(catId) {
    setActiveCategory(catId);
    if (!PARTNER_CATEGORIES.has(catId)) return;

    const popup = window.open('', '_blank');
    if (popup) popup.opener = null;

    try {
      const { url } = await gatewayApi.resolvePartner(catId);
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
      showNotice('error', err.message || 'Unable to open partner portal');
    }
  }

  return (
    <div className="appitrip-page">
      {view === 'hotel-detail' && selectedHotel ? (
        <HotelDetailPage
          hotel={selectedHotel}
          user={user}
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
          onOpenGallery={(h) => openHotelGallery(h)}
          onBookThisNow={(opt) => {
            setSelectedRoomOption(opt);
            setView('review-booking');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          onRequireLogin={() => setAuthModalOpen(true)}
          onNotify={showNotice}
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

      {/* Panoramic Hero Banner (MMT Dark Horizon + Goibibo Coral Glow & Curved Arc) */}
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

        {/* Floating Category Bar + Main Search Widget (MMT x Goibibo) */}
        <div className="search-wrapper">
          <div className="hero-headline-row">
            <span className="hero-kicker">🔒 Cipher-Protected Travel • Instant Confirmation</span>
            <h1 className="hero-headline">Book Hotels, Holidays &amp; Verified Stays on AppiTrip</h1>
          </div>

          <div className="category-strip">
            {CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                className={`cat-tab ${activeCategory === cat.id ? 'active' : ''}`}
                onClick={() => handleCategorySelect(cat.id)}
              >
                {cat.badge && <span className="cat-mini-badge">{cat.badge}</span>}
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
                  Hourly Stays <span className="new-tag">new</span>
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
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleSearch();
                    }
                  }}
                  placeholder="Enter city or property..."
                />
                <span className="cell-sub">India &amp; International • Press Enter</span>
              </div>

              <div className={`search-cell ${datePickerMode === 'checkin' ? 'date-active' : ''}`}>
                <button
                  type="button"
                  data-date-trigger="true"
                  className="date-cell-btn"
                  onClick={() => {
                    setGuestPopup(false);
                    setDatePickerMode((prev) => (prev === 'checkin' ? null : 'checkin'));
                  }}
                >
                  <span className="cell-label">Check-In ▾</span>
                  <div className="date-big">
                    <strong>{checkInInfo.day}</strong> {checkInInfo.monthYear}
                  </div>
                  <span className="cell-sub">{checkInInfo.weekday}</span>
                </button>
                {datePickerMode === 'checkin' && (
                  <DateCalendarPopover
                    openMode="checkin"
                    checkIn={checkIn}
                    checkOut={checkOut}
                    onUpdateDates={(nextIn, nextOut) => {
                      setCheckIn(nextIn);
                      setCheckOut(nextOut);
                    }}
                    onModeChange={setDatePickerMode}
                    onClose={() => setDatePickerMode(null)}
                  />
                )}
              </div>

              <div className={`search-cell ${datePickerMode === 'checkout' ? 'date-active' : ''}`}>
                <button
                  type="button"
                  data-date-trigger="true"
                  className="date-cell-btn"
                  onClick={() => {
                    setGuestPopup(false);
                    setDatePickerMode((prev) => (prev === 'checkout' ? null : 'checkout'));
                  }}
                >
                  <span className="cell-label">Check-Out ▾</span>
                  <div className="date-big">
                    <strong>{checkOutInfo.day}</strong> {checkOutInfo.monthYear}
                  </div>
                  <span className="cell-sub">{checkOutInfo.weekday}</span>
                </button>
                {datePickerMode === 'checkout' && (
                  <DateCalendarPopover
                    openMode="checkout"
                    checkIn={checkIn}
                    checkOut={checkOut}
                    onUpdateDates={(nextIn, nextOut) => {
                      setCheckIn(nextIn);
                      setCheckOut(nextOut);
                    }}
                    onModeChange={setDatePickerMode}
                    onClose={() => setDatePickerMode(null)}
                    alignRight
                  />
                )}
              </div>

              <div
                className="search-cell relative"
                onClick={() => {
                  setDatePickerMode(null);
                  setGuestPopup((v) => !v);
                }}
              >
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
                  onChange={(e) => applyCatalogFilter({ search: appliedSearch, price: e.target.value })}
                >
                  {PRICE_BUCKETS.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Goibibo-Inspired Special Savings & Fare Chips */}
            <div className="fare-chips-row">
              <span className="fare-row-label">Select Fare Benefit:</span>
              <div className="fare-chips-scroll">
                {FARE_CHIPS.map((chip) => (
                  <button
                    key={chip.id}
                    type="button"
                    className={`fare-chip ${fareChip === chip.id ? 'active' : ''}`}
                    onClick={() => setFareChip(chip.id)}
                  >
                    <div className="fare-chip-top">
                      <strong>{chip.label}</strong>
                      {chip.badge && (
                        <span className={`fare-mini-tag ${chip.badge.toLowerCase()}`}>{chip.badge}</span>
                      )}
                    </div>
                    <small>{chip.sub}</small>
                  </button>
                ))}
              </div>
            </div>

            <div className="trending-row">
              <span>Trending Destinations:</span>
              {TRENDING_SEARCHES.map((place) => (
                <button
                  key={place}
                  type="button"
                  className="trend-chip"
                  onClick={() => {
                    setCityQuery(place);
                    applyCatalogFilter({ search: place, price: priceBucket, scroll: true });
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
                    applyCatalogFilter({ search: '', price: 'all' });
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

        <svg className="hero-wave" viewBox="0 0 1440 56" preserveAspectRatio="none" aria-hidden="true">
          <path d="M0,0 C420,56 1020,56 1440,0 L1440,56 L0,56 Z" fill="#f1f4f9" />
        </svg>
      </header>

      <main className="main-content">
        {toast.text && <div className={`toast-banner ${toast.type}`}>{toast.text}</div>}

        {/* Offers For You (Goibibo Deal Carousel x MMT Category Tabs) */}
        <section className="section-card">
          <div className="offers-header">
            <div className="offers-left">
              <h2>Offers For You</h2>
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
              className="view-all-outline-pill"
              onClick={() => {
                setOfferTab('All Offers');
                applyCatalogFilter({ search: '', price: 'all' });
              }}
            >
              View All Deals →
            </button>
          </div>

          <div className="offers-grid">
            {filteredOffers.map((offer) => (
              <article key={offer.id} className="offer-card">
                <div className="offer-thumb" style={{ background: offer.accent }}>
                  <span className="offer-status-pill">{offer.status}</span>
                  <span>{offer.badge}</span>
                </div>
                <div className="offer-body">
                  <div className="offer-top-meta">
                    <span className="offer-validity">{offer.validity}</span>
                    <span className="tnc">T&amp;C&apos;S APPLY</span>
                  </div>
                  <h3>{offer.title}</h3>
                  <p>{offer.subtitle}</p>
                  <div className="offer-footer">
                    <span className="offer-code">Code: {offer.code}</span>
                    <button
                      type="button"
                      className="book-link coral"
                      onClick={() => copyPromoCode(offer.code)}
                    >
                      COPY &amp; BOOK
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </section>

        {/* Popular Destinations Asymmetric Bento Showcase (Goibibo Inspired) */}
        <section className="section-card">
          <div className="offers-header">
            <div className="offers-left">
              <h2>Popular Destinations</h2>
              <div className="offer-tabs">
                {VACATION_THEMES.map((theme) => (
                  <button
                    key={theme}
                    type="button"
                    className={activeTheme === theme ? 'active' : ''}
                    onClick={() => setActiveTheme(theme)}
                  >
                    {theme}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className={`popular-bento-grid ${filteredMosaic.length === 1 ? 'single' : ''}`}>
            {filteredMosaic.map((spot, idx) => {
              const liveMatch = findShowcaseHotel(spot);
              const isHeroTile = activeTheme === 'All Getaways' && idx === 0;
              return (
                <button
                  key={spot.city}
                  type="button"
                  className={`bento-tile ${isHeroTile ? 'tall' : ''}`}
                  style={{ background: spot.gradient }}
                  onClick={() => {
                    setCityQuery(spot.city);
                    applyCatalogFilter({ search: spot.city, price: priceBucket, scroll: true });
                  }}
                >
                  {liveMatch?.hotel_photo && (
                    <img
                      src={liveMatch.hotel_photo}
                      alt={`${spot.city} featured stay`}
                      className="bento-bg-img"
                      loading="lazy"
                      decoding="async"
                    />
                  )}
                  <div className="bento-scrim" />
                  <div className="bento-content">
                    <span className="bento-tag">{spot.tag}</span>
                    <h3>{spot.city}</h3>
                    <p>{spot.tagline}</p>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Flagship Hotel Stores on AppiTrip (matches Screenshot 2) */}
        <section className="flagship-card">
          <div className="flagship-title">
            <h2>Flagship Hotel Stores on AppiTrip</h2>
          </div>
          <div className="flagship-grid">
            {FLAGSHIP_HOTELS.map((brand) => {
              const liveBrand = findShowcaseHotel(brand);
              return (
                <button
                  key={brand.name}
                  type="button"
                  className="flagship-item"
                  style={{ background: brand.gradient }}
                  onClick={() => {
                    setCityQuery(brand.location);
                    applyCatalogFilter({ search: brand.location, price: priceBucket, scroll: true });
                  }}
                >
                  {liveBrand?.hotel_photo && (
                    <img
                      src={liveBrand.hotel_photo}
                      alt={`${brand.name} featured stay`}
                      className="flagship-bg-img"
                      loading="lazy"
                      decoding="async"
                    />
                  )}
                  <div className="flagship-scrim" />
                  <span className="hotel-badge">{brand.tag}</span>
                  <strong className="flagship-name">{brand.name}</strong>
                </button>
              );
            })}
          </div>
        </section>

        {/* Live Encrypted Property Listings & Admin Catalog */}
        <section ref={dealsSectionRef} className="section-card">
          <div className="deals-header">
            <div>
              <h2>
                AppiTrip Live Stays &amp; Travel Packages
                {appliedSearch ? ` — "${appliedSearch}"` : ''}
              </h2>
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
          ) : products.length === 0 ? (
            <div className="empty-deals">
              <p>No live hotels matched &quot;{appliedSearch}&quot;.</p>
              <button
                type="button"
                className="secondary-pill"
                onClick={() => {
                  setCityQuery('');
                  applyCatalogFilter({ search: '', price: 'all' });
                }}
              >
                Show All Registered Hotels
              </button>
            </div>
          ) : (
            <>
              <div className="deals-grid">
                {products.map((item) => {
                  const isWish = wishlistIds.includes(item.id);
                  const isAdmin = user?.role === 'admin';
                  const roomPhotos = Array.isArray(item.room_photos) ? item.room_photos : [];
                  const roomPhotoCount = item.room_photo_count ?? roomPhotos.length;
                  return (
                    <article
                      key={item.id}
                      className="deal-card clickable"
                      onClick={() => openHotelDetail(item)}
                    >
                      <div className="hotel-cover">
                        {item.hotel_photo ? (
                          <img src={item.hotel_photo} alt={item.name} loading="lazy" decoding="async" />
                        ) : (
                          <div className="hotel-cover-placeholder">
                            <span>APPITRIP VERIFIED STAY</span>
                          </div>
                        )}
                        <span className="stay-verified-badge">✓ Verified Stay</span>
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
                        {roomPhotoCount > 0 && (
                          <button
                            type="button"
                            className="rooms-count-pill"
                            onClick={(e) => {
                              e.stopPropagation();
                              openHotelGallery(item);
                            }}
                          >
                            🛏 {roomPhotoCount} Room Photo{roomPhotoCount > 1 ? 's' : ''}
                          </button>
                        )}
                      </div>

                      <div className="deal-body-pad">
                        <div className="deal-title-line">
                          <h4>{item.name}</h4>
                          {Number(item.review_count) > 0 && (
                            <span className="card-rating-pill">
                              ★ {Number(item.avg_rating).toFixed(1)} ({item.review_count})
                            </span>
                          )}
                        </div>
                        {item.address && <p className="hotel-address">📍 {item.address}</p>}
                        <p className="hotel-timings">
                          🕒 Check-in: <strong>{formatTime12h(item.checkin_time)}</strong> • Check-out:{' '}
                          <strong>{formatTime12h(item.checkout_time)}</strong>
                        </p>
                        <p className="deal-desc">{item.description || 'Verified AppiTrip stay & package'}</p>

                        <div className="deal-footer">
                          <div>
                            <div className="price-strike-row">
                              <span className="mrp-mini">
                                ₹{Math.round(Number(item.price) * 1.35).toLocaleString('en-IN')}
                              </span>
                              {item.stock <= 10 && (
                                <span className="urgency-mini">Only {item.stock} left</span>
                              )}
                            </div>
                            <strong className="deal-price">₹{Number(item.price).toLocaleString('en-IN')}</strong>
                            <span className="deal-stock"> / night</span>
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

              {hotelPagination.total > 0 && (
                <div className="pagination-bar">
                  <span className="page-summary">
                    Showing {(hotelPagination.page - 1) * hotelPagination.limit + 1}–
                    {Math.min(hotelPagination.page * hotelPagination.limit, hotelPagination.total)} of{' '}
                    {hotelPagination.total} hotels
                  </span>
                  {hotelPagination.totalPages > 1 && (
                    <div className="page-controls">
                      <button
                        type="button"
                        className="page-btn"
                        disabled={!hotelPagination.hasPrev}
                        onClick={() => handlePageChange(hotelPagination.page - 1)}
                      >
                        ← Prev
                      </button>
                      {getPageNumbers(hotelPagination.page, hotelPagination.totalPages).map((entry, idx) =>
                        entry === '...' ? (
                          <span key={`ellipsis-${idx}`} className="page-ellipsis">
                            …
                          </span>
                        ) : (
                          <button
                            key={entry}
                            type="button"
                            className={`page-btn ${entry === hotelPagination.page ? 'active' : ''}`}
                            onClick={() => handlePageChange(entry)}
                          >
                            {entry}
                          </button>
                        )
                      )}
                      <button
                        type="button"
                        className="page-btn"
                        disabled={!hotelPagination.hasNext}
                        onClick={() => handlePageChange(hotelPagination.page + 1)}
                      >
                        Next →
                      </button>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </section>

        {/* Destinations 3x4 Grid (MMT Directory) */}
        <section className="section-card">
          <h2 className="dir-heading">Explore Hotels Across Popular Cities</h2>
          <div className="destinations-grid">
            {DESTINATIONS.map((dest) => (
              <button
                key={dest.city}
                type="button"
                className="dest-item"
                onClick={() => {
                  setCityQuery(`${dest.city}, India`);
                  applyCatalogFilter({ search: dest.city, price: priceBucket, scroll: true });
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

        {/* Savings & Trust Footer (Goibibo Style Strip) */}
        <section className="app-promo-strip">
          <div>
            <span className="promo-kicker">APPITRIP EXCLUSIVE SAVINGS</span>
            <h3>Save Extra 10% on First Hotel Booking — Use Code APPITRIP10</h3>
            <p>Zero hidden charges • Instant email booking vouchers • Verified guest ratings</p>
          </div>
          <button
            type="button"
            className="promo-copy-cta"
            onClick={() => copyPromoCode('APPITRIP10')}
          >
            Copy Code: APPITRIP10
          </button>
        </section>
      </main>

      <footer className="site-footer">
        <div className="footer-inner">
          <div className="footer-cols">
            <div>
              <h4>OUR PRODUCTS</h4>
              <p>Domestic &amp; International Hotels</p>
              <p>Holiday Packages &amp; Resorts</p>
              <p>Authorised IRCTC Train Portal</p>
            </div>
            <div>
              <h4>POPULAR CITIES</h4>
              <p>Goa • Mumbai • New Delhi</p>
              <p>Jaipur • Manali • Bangalore</p>
              <p>Dubai • Singapore • Bangkok</p>
            </div>
            <div>
              <h4>SECURITY &amp; TRUST</h4>
              <p>ECDH P-256 + AES-256-GCM Cipher</p>
              <p>Encrypted Transactional Bookings</p>
              <p>24×7 Email OTP &amp; Voucher Alerts</p>
            </div>
            <div>
              <h4>SUPPORTED PAYMENTS</h4>
              <div className="trust-badges-row">
                <span>UPI</span>
                <span>VISA</span>
                <span>MasterCard</span>
                <span>RuPay</span>
              </div>
            </div>
          </div>
          <div className="footer-bottom">
            <AppiTripLogo dark />
            <span>© 2027 AppiTrip Travel Platform • Inspired by MakeMyTrip &amp; Goibibo</span>
          </div>
        </div>
      </footer>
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
          showNotice('success', wasEdit ? 'Hotel details updated on AppiTrip!' : 'Hotel registered on AppiTrip!');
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
            {galleryHotel.room_photos === undefined && (galleryHotel.room_photo_count || 0) > 0 && (
              <p className="muted-sub">Loading CDN room photos...</p>
            )}
            <div className="gallery-grid">
              {galleryHotel.hotel_photo && (
                <figure className="gallery-fig">
                  <img src={galleryHotel.hotel_photo} alt={`${galleryHotel.name} exterior`} loading="lazy" decoding="async" />
                  <figcaption>Hotel Cover Photo</figcaption>
                </figure>
              )}
              {(galleryHotel.room_photos || []).map((src, idx) => (
                <figure key={idx} className="gallery-fig">
                  <img src={src} alt={`Room ${idx + 1}`} loading="lazy" decoding="async" />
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
