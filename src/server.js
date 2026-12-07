'use strict';
const config = require('./config/env');
const db = require('./db/pool');
const { migrate } = require('./db/migrate');
const crypto = require('./lib/crypto');
const auth = require('./middleware/auth');
const authService = require('./modules/auth/service');
const scheduler = require('./jobs/scheduler');
const { createApp } = require('./app');

async function main() {
  const cfg = config.load();
  const pool = db.init(cfg);
  crypto.init(cfg.encKey);
  auth.init(cfg);
  authService.init(cfg);
  await migrate(pool);
  const app = createApp(cfg);
  const server = app.listen(cfg.port, () => console.log(`Sangam v3 listening on :${cfg.port}`));
  if (cfg.runJobs) scheduler.start();

  const shutdown = () => {
    console.log('Shutting down…');
    scheduler.stop();
    server.close(() => db.close().then(() => process.exit(0)));
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

main().catch((e) => { console.error('Failed to start:', e.message); process.exit(1); });
