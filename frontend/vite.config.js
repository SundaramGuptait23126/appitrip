import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import gwHandler from './api/v1/gw.js';

function localBffPlugin() {
  return {
    name: 'local-vercel-bff',
    configureServer(server) {
      server.middlewares.use('/api/v1/gw', async (req, res, next) => {
        if (req.method !== 'GET' && req.method !== 'POST') {
          return next();
        }
        try {
          await gwHandler(req, res);
        } catch (err) {
          console.error('[local-bff] error:', err);
          if (!res.headersSent) {
            res.statusCode = 500;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: 'Local BFF failure' }));
          }
        }
      });
    }
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  for (const key of ['LAPTOP_GATEWAY_URL', 'GATEWAY_AES_KEY', 'GATEWAY_HMAC_KEY', 'BFF_ECDH_PRIVATE_KEY']) {
    if (env[key] && !process.env[key]) {
      process.env[key] = env[key];
    }
  }

  return {
    plugins: [react(), localBffPlugin()]
  };
});
