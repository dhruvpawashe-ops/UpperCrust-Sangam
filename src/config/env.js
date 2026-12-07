'use strict';
// Central, validated configuration. The app refuses to boot with unsafe settings.
const required = (name) => {
  const v = process.env[name];
  if (!v) throw new Error(`Missing required environment variable ${name}`);
  return v;
};

function load() {
  const nodeEnv = process.env.NODE_ENV || 'development';
  const jwtSecret = required('JWT_SECRET');
  if (jwtSecret.length < 32) throw new Error('JWT_SECRET must be at least 32 characters');

  const encKey = required('FIELD_ENCRYPTION_KEY');
  if (!/^[0-9a-fA-F]{64}$/.test(encKey)) {
    throw new Error('FIELD_ENCRYPTION_KEY must be 64 hex characters (32 bytes). Generate: openssl rand -hex 32');
  }

  return Object.freeze({
    nodeEnv,
    isProd: nodeEnv === 'production',
    port: Number(process.env.PORT || 3000),
    databaseUrl: required('DATABASE_URL'),
    dbSsl: process.env.DATABASE_SSL !== 'false',
    jwtSecret,
    jwtTtl: process.env.JWT_TTL || '12h',
    encKey: Buffer.from(encKey, 'hex'),
    allowedOrigins: (process.env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean),
    runJobs: process.env.RUN_JOBS !== 'false',
    timezone: 'Asia/Kolkata',
  });
}

module.exports = { load };
