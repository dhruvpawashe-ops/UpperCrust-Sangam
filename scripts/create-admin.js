'use strict';
// Usage: ADMIN_USERNAME=sanjay ADMIN_NAME="Sanjay" ADMIN_PASSWORD='...' npm run create-admin
const config = require('../src/config/env');
const db = require('../src/db/pool');
const { migrate } = require('../src/db/migrate');
const pw = require('../src/modules/auth/password');

(async () => {
  const cfg = config.load();
  const pool = db.init(cfg);
  await migrate(pool);
  const { ADMIN_USERNAME: u, ADMIN_NAME: n, ADMIN_PASSWORD: p } = process.env;
  if (!u || !n || !p) throw new Error('Set ADMIN_USERNAME, ADMIN_NAME and ADMIN_PASSWORD');
  pw.assertStrong(p);
  const { rows } = await db.query(
    `INSERT INTO users (username, full_name, role, password_hash, must_change_password)
     VALUES (lower($1), $2, 'admin', $3, true)
     ON CONFLICT ((lower(username))) DO UPDATE SET role = 'admin', is_active = true, password_hash = EXCLUDED.password_hash,
       must_change_password = true, token_version = users.token_version + 1
     RETURNING id, username`, [u, n, await pw.hash(p)]);
  console.log(`Admin ready: ${rows[0].username}. You will be asked to change the password at first login.`);
  await db.close();
})().catch(async (e) => { console.error(e.message); await db.close(); process.exit(1); });
