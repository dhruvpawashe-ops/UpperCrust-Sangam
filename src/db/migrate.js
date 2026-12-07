'use strict';
// Applies db/migrations/*.sql in order, once each, inside a transaction per file.
const fs = require('fs');
const path = require('path');

const DIR = path.join(__dirname, '..', '..', 'db', 'migrations');

async function migrate(pool, log = console.log) {
  await pool.query(`CREATE SCHEMA IF NOT EXISTS sangam;
    CREATE TABLE IF NOT EXISTS sangam.schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`);
  const done = new Set((await pool.query('SELECT name FROM sangam.schema_migrations')).rows.map((r) => r.name));
  const files = fs.readdirSync(DIR).filter((f) => f.endsWith('.sql')).sort();
  for (const f of files) {
    if (done.has(f)) continue;
    const sql = fs.readFileSync(path.join(DIR, f), 'utf8');
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(sql);
      await client.query('INSERT INTO sangam.schema_migrations(name) VALUES ($1)', [f]);
      await client.query('COMMIT');
      log(`[migrate] applied ${f}`);
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw new Error(`Migration ${f} failed: ${err.message}`);
    } finally {
      client.release();
    }
  }
}

module.exports = { migrate };
