'use strict';
const config = require('../src/config/env');
const db = require('../src/db/pool');
const { migrate } = require('../src/db/migrate');
(async () => {
  const pool = db.init(config.load());
  await migrate(pool);
  console.log('Migrations up to date');
  await db.close();
})().catch(async (e) => { console.error(e.message); await db.close(); process.exit(1); });
