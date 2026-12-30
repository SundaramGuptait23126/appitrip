import crypto from 'node:crypto';

const ecdh = crypto.createECDH('prime256v1');
ecdh.generateKeys();

const secrets = {
  JWT_ACCESS_SECRET: crypto.randomBytes(48).toString('hex'),
  JWT_REFRESH_SECRET: crypto.randomBytes(48).toString('hex'),
  INTERNAL_SERVICE_SECRET: crypto.randomBytes(32).toString('hex'),
  GATEWAY_AES_KEY: crypto.randomBytes(32).toString('hex'),
  GATEWAY_HMAC_KEY: crypto.randomBytes(32).toString('hex'),
  REDIS_AES_KEY: crypto.randomBytes(32).toString('hex'),
  REDIS_HMAC_KEY: crypto.randomBytes(32).toString('hex'),
  BFF_ECDH_PRIVATE_KEY: ecdh.getPrivateKey('hex').padStart(64, '0'),
  BFF_ECDH_PUBLIC_KEY: ecdh.getPublicKey('base64')
};

console.log('=== Copy these generated secrets into your .env files & Vercel Env Vars ===\n');
for (const [k, v] of Object.entries(secrets)) {
  console.log(`${k}=${v}`);
}
