import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express from 'express';
import helmet from 'helmet';
import { compressionMiddleware } from '../../shared/compressionMiddleware.js';
import { requireEnv } from '../../shared/env.js';
import { configureHttpTimeouts } from '../../shared/httpTuning.js';
import { requireInternalSecret } from '../../shared/internalAuth.js';
import { warmKafkaProducer } from '../../shared/kafkaClient.js';
import { warmRedisClient } from '../../shared/redisCipher.js';
import { ensureReviewSchema, isSchemaReady } from './db.js';
import reviewRoutes from './routes.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../.env') });

requireEnv(['POSTGRES_URL', 'INTERNAL_SERVICE_SECRET']);

const app = express();
const PORT = Number(process.env.PORT || 4005);
const HOST = process.env.HOST || '127.0.0.1';

app.disable('x-powered-by');
app.use(helmet());
app.use(compressionMiddleware({ threshold: 256 }));
app.use(express.json({ limit: '64kb' }));

app.get('/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'review-service',
    ready: isSchemaReady(),
    compression: ['br', 'gzip']
  });
});

app.use('/reviews', requireInternalSecret(process.env.INTERNAL_SERVICE_SECRET), reviewRoutes);

const server = app.listen(PORT, HOST, () => {
  console.log(`[review-service] listening on http://${HOST}:${PORT}`);
  warmRedisClient();
  warmKafkaProducer('review-service');
});
configureHttpTimeouts(server);

try {
  await ensureReviewSchema();
  console.log('[review-service] PostgreSQL schema ready (hotel_reviews)');
} catch (err) {
  console.warn(
    `[review-service] PostgreSQL not ready at boot (${err.message}); retrying on demand.`
  );
}
