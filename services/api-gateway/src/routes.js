import { Router } from 'express';
import { optionalJwt, requireJwt } from './jwtMiddleware.js';
import { forwardToService } from './proxy.js';

const router = Router();

const authUrl = () => process.env.AUTH_SERVICE_URL;
const productUrl = () => process.env.PRODUCT_SERVICE_URL;
const hotelUrl = () => process.env.HOTEL_SERVICE_URL || 'http://127.0.0.1:4003';
const bookingUrl = () => process.env.BOOKING_SERVICE_URL || 'http://127.0.0.1:4004';
const reviewUrl = () => process.env.REVIEW_SERVICE_URL || 'http://127.0.0.1:4005';

const PARTNER_URLS = {
  trains: () => process.env.PARTNER_TRAINS_URL || 'https://www.irctc.co.in/nget/train-search',
  buses: () => process.env.PARTNER_BUSES_URL || 'https://www.redbus.in/'
};

// Encrypted partner link resolver (URL stays hidden on backend & encrypted over cipher suite)
router.get('/partners/:slug', (req, res) => {
  const resolver = PARTNER_URLS[req.params.slug];
  if (!resolver) {
    return res.sendEncrypted(404, { error: 'Partner portal not found' });
  }
  return res.sendEncrypted(200, { url: resolver() });
});

// Public Auth REST routes
router.post('/auth/otp/send', (req, res) => forwardToService(authUrl(), '/auth/otp/send', req, res));
router.post('/auth/otp/login', (req, res) => forwardToService(authUrl(), '/auth/otp/login', req, res));
router.post('/auth/register', (req, res) => forwardToService(authUrl(), '/auth/register', req, res));
router.post('/auth/login', (req, res) => forwardToService(authUrl(), '/auth/login', req, res));
router.post('/auth/refresh', (req, res) => forwardToService(authUrl(), '/auth/refresh', req, res));
router.post('/auth/logout', (req, res) => forwardToService(authUrl(), '/auth/logout', req, res));

// Protected Auth REST route
router.get('/auth/me', requireJwt, (req, res) => forwardToService(authUrl(), '/auth/me', req, res));

const ALLOWED_LIST_PARAMS = ['page', 'limit', 'search', 'price', 'rating'];

function forwardListWithQuery(baseUrl, path, req, res) {
  const params = new URLSearchParams();
  const metaQuery = req.cipherMeta?.query && typeof req.cipherMeta.query === 'object' ? req.cipherMeta.query : {};
  for (const key of ALLOWED_LIST_PARAMS) {
    const raw = metaQuery[key] ?? req.query?.[key];
    if (raw !== undefined && raw !== null && String(raw).trim() !== '') {
      params.set(key, String(raw).trim().slice(0, 120));
    }
  }
  const qs = params.toString();
  return forwardToService(baseUrl, qs ? `${path}?${qs}` : path, req, res);
}

// Public Travel Catalog REST routes (still encrypted via gateway cipher)
router.get('/products', (req, res) => forwardListWithQuery(productUrl(), '/products', req, res));
router.get('/products/:id', (req, res) =>
  forwardToService(productUrl(), `/products/${encodeURIComponent(req.params.id)}`, req, res)
);

// Protected Product Microservice REST routes (JWT required)
router.post('/products', requireJwt, (req, res) => forwardToService(productUrl(), '/products', req, res));
router.put('/products/:id', requireJwt, (req, res) =>
  forwardToService(productUrl(), `/products/${encodeURIComponent(req.params.id)}`, req, res)
);
router.delete('/products/:id', requireJwt, (req, res) =>
  forwardToService(productUrl(), `/products/${encodeURIComponent(req.params.id)}`, req, res)
);

// Public Hotel Catalog REST routes (encrypted via gateway cipher)
router.get('/hotels', (req, res) => forwardListWithQuery(hotelUrl(), '/hotels', req, res));
router.get('/hotels/:id', (req, res) =>
  forwardToService(hotelUrl(), `/hotels/${encodeURIComponent(req.params.id)}`, req, res)
);

// Protected Hotel Microservice REST routes (JWT + Admin role enforced)
router.post('/hotels', requireJwt, (req, res) => forwardToService(hotelUrl(), '/hotels', req, res));
router.put('/hotels/:id', requireJwt, (req, res) =>
  forwardToService(hotelUrl(), `/hotels/${encodeURIComponent(req.params.id)}`, req, res)
);
router.delete('/hotels/:id', requireJwt, (req, res) =>
  forwardToService(hotelUrl(), `/hotels/${encodeURIComponent(req.params.id)}`, req, res)
);

// Protected Bookings Microservice REST routes (JWT required)
router.get('/bookings', requireJwt, (req, res) => forwardListWithQuery(bookingUrl(), '/bookings', req, res));
router.post('/bookings', requireJwt, (req, res) => forwardToService(bookingUrl(), '/bookings', req, res));

// Hotel Reviews & Ratings Microservice REST routes (Auth-linked + Cipher Suite)
router.get('/reviews/hotel/:hotelId', optionalJwt, (req, res) =>
  forwardListWithQuery(reviewUrl(), `/reviews/hotel/${encodeURIComponent(req.params.hotelId)}`, req, res)
);
router.get('/reviews/my', requireJwt, (req, res) =>
  forwardListWithQuery(reviewUrl(), '/reviews/my', req, res)
);
router.post('/reviews', requireJwt, (req, res) => forwardToService(reviewUrl(), '/reviews', req, res));
router.delete('/reviews/:id', requireJwt, (req, res) =>
  forwardToService(reviewUrl(), `/reviews/${encodeURIComponent(req.params.id)}`, req, res)
);

router.use((_req, res) => {
  return res.sendEncrypted(404, { error: 'Gateway route not found' });
});

export default router;
