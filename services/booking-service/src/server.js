import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express from 'express';
import helmet from 'helmet';
import { requireEnv } from '../../shared/env.js';
import { configureHttpTimeouts } from '../../shared/httpTuning.js';
import { requireInternalSecret } from '../../shared/internalAuth.js';
import { warmUpMailService } from './bookingMailer.js';
import { ensureBookingSchema, isSchemaReady } from './db.js';
import { startBookingKafkaWorkers } from './outboxWorker.js';
import bookingRoutes from './routes.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../.env') });

requireEnv(['POSTGRES_URL', 'INTERNAL_SERVICE_SECRET']);

const app = express();
const PORT = Number(process.env.PORT || 4004);
const HOST = process.env.HOST || '127.0.0.1';

app.disable('x-powered-by');
app.use(helmet());
app.use(express.json({ limit: '128kb' }));

app.get('/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'booking-service',
    ready: isSchemaReady()
  });
});

app.use('/bookings', requireInternalSecret(process.env.INTERNAL_SERVICE_SECRET), bookingRoutes);

const server = app.listen(PORT, HOST, () => {
  console.log(`[booking-service] listening on http://${HOST}:${PORT}`);
  warmUpMailService();
});
configureHttpTimeouts(server);

try {
  await ensureBookingSchema();
  console.log('[booking-service] PostgreSQL schema ready (bookings & outbox)');
  startBookingKafkaWorkers();
} catch (err) {
  console.warn(
    `[booking-service] PostgreSQL not ready at boot (${err.message}); ensure Aiven PostgreSQL is Running. Retrying on demand.`
  );
}
