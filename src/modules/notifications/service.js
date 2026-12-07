'use strict';
const db = require('../../db/pool');

// dedupeKey makes repeated job runs idempotent (one notification per key per user).
async function notify(c, { userId, type, title, body = null, link = null, dedupeKey = null }) {
  if (!userId) return;
  await c.query(
    `INSERT INTO notifications (user_id, type, title, body, link, dedupe_key) VALUES ($1,$2,$3,$4,$5,$6)
     ON CONFLICT (user_id, dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING`,
    [userId, type, title, body, link, dedupeKey]);
}

async function toRoles(c, roles, payload) {
  const { rows } = await c.query('SELECT id FROM users WHERE is_active AND role = ANY($1)', [roles]);
  for (const u of rows) await notify(c, { ...payload, userId: u.id });
}

async function importDigest(result) {
  const { rows } = await db.query(
    `SELECT owner_user_id, count(*)::int AS n, count(*) FILTER (WHERE priority = 1)::int AS hot
       FROM opportunities WHERE generated_batch = $1 AND status = 'open' AND owner_user_id IS NOT NULL
      GROUP BY owner_user_id`, [result.batchId]);
  for (const r of rows) {
    await notify(db, { userId: r.owner_user_id, type: 'import', link: '#/opportunities',
      title: `${r.n} new action items from NJ report ${result.asOn}`,
      body: r.hot ? `${r.hot} are high priority.` : null, dedupeKey: `import:${result.batchId}` });
  }
  await toRoles(db, ['admin', 'head', 'management'], { type: 'import', link: '#/imports',
    title: `NJ report ${result.asOn} loaded`, dedupeKey: `import:${result.batchId}`,
    body: `${result.investors} investors · ${result.created} new · ${result.opportunities.created} new opportunities` });
}

async function list(userId, { unreadOnly }) {
  const { rows } = await db.query(
    `SELECT id, type, title, body, link, is_read, created_at FROM notifications
      WHERE user_id = $1 AND ($2::boolean IS FALSE OR NOT is_read) ORDER BY created_at DESC LIMIT 50`,
    [userId, !!unreadOnly]);
  const { rows: [c] } = await db.query(
    'SELECT count(*)::int AS n FROM notifications WHERE user_id = $1 AND NOT is_read', [userId]);
  return { items: rows, unread: c.n };
}

async function markRead(userId, ids) {
  if (ids === 'all') await db.query('UPDATE notifications SET is_read = true WHERE user_id = $1', [userId]);
  else await db.query('UPDATE notifications SET is_read = true WHERE user_id = $1 AND id = ANY($2::uuid[])', [userId, ids]);
}

module.exports = { notify, toRoles, importDigest, list, markRead };
