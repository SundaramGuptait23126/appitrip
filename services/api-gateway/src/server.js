import dotenv from 'dotenv';
import express from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import { compressionMiddleware } from '../../shared/compressionMiddleware.js';
import { requireEnv } from '../../shared/env.js';
import { configureHttpTimeouts } from '../../shared/httpTuning.js';
import { gatewayCipherMiddleware } from './cipherMiddleware.js';
import gatewayRoutes from './routes.js';

dotenv.config({ path: new URL('../.env', import.meta.url) });

requireEnv([
  'AUTH_SERVICE_URL',
  'PRODUCT_SERVICE_URL',
  'JWT_ACCESS_SECRET',
  'INTERNAL_SERVICE_SECRET',
  'GATEWAY_AES_KEY',
  'GATEWAY_HMAC_KEY'
]);

const app = express();
app.set('trust proxy', 1);
app.use(helmet());
app.use(compressionMiddleware({ threshold: 512 }));
app.use(
  rateLimit({
    windowMs: 60 * 1000,
    max: 120,
    standardHeaders: true,
    legacyHeaders: false
  })
);
app.use(express.json({ limit: '5mb' }));

app.get('/health', (_req, res) => {
  res.json({ service: 'api-gateway', status: 'ok' });
});

app.use('/gw', gatewayCipherMiddleware, gatewayRoutes);

app.use((_req, res) => {
  res.status(404).json({ error: 'Not found' });
});

const port = Number(process.env.PORT || 4000);
const host = process.env.HOST || '127.0.0.1';

const server = app.listen(port, host, () => {
  console.log(`[api-gateway] listening on http://${host}:${port}`);
});
configureHttpTimeouts(server);
