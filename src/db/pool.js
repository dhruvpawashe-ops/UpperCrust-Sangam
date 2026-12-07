'use strict';
const { Pool, types } = require('pg');

// numeric → JS number (amounts fit safely in double up to ~9e15), bigint → number, date → 'YYYY-MM-DD'
types.setTypeParser(1700, (v) => (v === null ? null : Number(v)));
types.setTypeParser(20, (v) => (v === null ? null : Number(v)));
types.setTypeParser(1082, (v) => v);

let pool;

function init(cfg) {
  pool = new Pool({
    connectionString: cfg.databaseUrl,
    ssl: cfg.dbSsl ? { rejectUnauthorized: false } : false,
    max: 10,
    idleTimeoutMillis: 30_000,
    options: '-c search_path=sangam,public -c timezone=Asia/Kolkata',
  });
  pool.on('error', (err) => console.error('[db] idle client error', err.message));
  return pool;
}

const query = (text, params) => pool.query(text, params);

// Runs fn inside a transaction; rolls back on any error.
async function tx(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

const getPool = () => pool;
const close = () => pool && pool.end();

module.exports = { init, query, tx, getPool, close };
