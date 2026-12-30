import dotenv from 'dotenv';
import express from 'express';
import helmet from 'helmet';
import { requireEnv } from '../../shared/env.js';
import { configureHttpTimeouts } from '../../shared/httpTuning.js';
import { requireInternalSecret } from '../../shared/internalAuth.js';
import { ensureAuthSchema } from './db.js';
import { warmUpOtpService } from './otpService.js';
import authRoutes from './routes.js';

dotenv.config({ path: new URL('../.env', import.meta.url) });

requireEnv([
  'MYSQL_USER',
  'MYSQL_PASSWORD',
  'MYSQL_DATABASE',
  'JWT_ACCESS_SECRET',
  'JWT_REFRESH_SECRET',
  'INTERNAL_SERVICE_SECRET'
]);

const app = express();
app.use(helmet());
app.use(express.json({ limit: '100kb' }));

app.get('/health', (_req, res) => {
  res.json({ service: 'auth-service', status: 'ok' });
});

app.use('/auth', requireInternalSecret(process.env.INTERNAL_SERVICE_SECRET), authRoutes);

const port = Number(process.env.PORT || 4001);
const host = process.env.HOST || '127.0.0.1';

async function start() {
  await ensureAuthSchema();
  const server = app.listen(port, host, () => {
    console.log(`[auth-service] listening on http://${host}:${port}`);
    warmUpOtpService();
  });
  configureHttpTimeouts(server);
}

start().catch((err) => {
  console.error('[auth-service] fatal startup error:', err);
  process.exit(1);
});
