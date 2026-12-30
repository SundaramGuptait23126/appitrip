import dotenv from 'dotenv';
import express from 'express';
import helmet from 'helmet';
import { requireEnv } from '../../shared/env.js';
import { configureHttpTimeouts } from '../../shared/httpTuning.js';
import { requireInternalSecret } from '../../shared/internalAuth.js';
import { warmRedisClient } from '../../shared/redisCipher.js';
import { ensureProductSchema } from './db.js';
import productRoutes, { warmProductListCache } from './routes.js';

dotenv.config({ path: new URL('../.env', import.meta.url) });

requireEnv([
  'MYSQL_USER',
  'MYSQL_PASSWORD',
  'MYSQL_DATABASE',
  'INTERNAL_SERVICE_SECRET'
]);

const app = express();
app.use(helmet());
app.use(express.json({ limit: '500kb' }));

app.get('/health', (_req, res) => {
  res.json({ service: 'product-service', status: 'ok' });
});

app.use('/products', requireInternalSecret(process.env.INTERNAL_SERVICE_SECRET), productRoutes);

const port = Number(process.env.PORT || 4002);
const host = process.env.HOST || '127.0.0.1';

async function start() {
  await ensureProductSchema();
  const server = app.listen(port, host, () => {
    console.log(`[product-service] listening on http://${host}:${port}`);
  });
  configureHttpTimeouts(server);
  warmRedisClient().then((ready) => {
    if (ready) warmProductListCache();
  });
}

start().catch((err) => {
  console.error('[product-service] fatal startup error:', err);
  process.exit(1);
});
