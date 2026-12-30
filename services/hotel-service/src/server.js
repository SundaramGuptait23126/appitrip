import dotenv from 'dotenv';
import express from 'express';
import helmet from 'helmet';
import { requireEnv } from '../../shared/env.js';
import { getCloudinaryCloudName } from '../../shared/cloudinaryCdn.js';
import { configureHttpTimeouts } from '../../shared/httpTuning.js';
import { requireInternalSecret } from '../../shared/internalAuth.js';
import { warmRedisClient } from '../../shared/redisCipher.js';
import { ensureHotelSchema } from './db.js';
import { startHotelKafkaWorkers } from './kafkaWorkers.js';
import hotelRoutes, { warmHotelListCache } from './routes.js';

dotenv.config({ path: new URL('../.env', import.meta.url) });

requireEnv([
  'MYSQL_USER',
  'MYSQL_PASSWORD',
  'MYSQL_DATABASE',
  'INTERNAL_SERVICE_SECRET'
]);

const app = express();
app.use(helmet());
app.use(express.json({ limit: '5mb' }));

app.get('/health', (_req, res) => {
  res.json({ service: 'hotel-service', status: 'ok' });
});

app.use('/hotels', requireInternalSecret(process.env.INTERNAL_SERVICE_SECRET), hotelRoutes);

const port = Number(process.env.PORT || 4003);
const host = process.env.HOST || '127.0.0.1';

async function start() {
  await ensureHotelSchema();
  const cloudName = getCloudinaryCloudName();
  const server = app.listen(port, host, () => {
    console.log(`[hotel-service] listening on http://${host}:${port}`);
    if (cloudName) {
      console.log(`[hotel-service] Cloudinary CDN active (cloud: ${cloudName})`);
    } else {
      console.warn('[hotel-service] CLOUDINARY_URL not configured — image uploads blocked');
    }
  });
  configureHttpTimeouts(server);
  warmRedisClient().then((ready) => {
    if (ready) warmHotelListCache();
  });
  startHotelKafkaWorkers();
}

start().catch((err) => {
  console.error('[hotel-service] fatal startup error:', err);
  process.exit(1);
});
