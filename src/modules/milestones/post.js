'use strict';
// Writes one milestone to the feed, once. The key in milestones_hit is the guard: a milestone that was ever
// posted (even if a moderator later removed the post) is never posted again. Undoing the upload that caused it
// clears both, so a corrected re-upload can post it again.
const notify = require('../notifications/service');

const first = (name) => String(name || '').split(/\s+/)[0];

// also: lower marks crossed in the same upload, recorded silently so they never post later.
async function record(c, { key, rule, userId = null, title, body = null, sourceRef, everyone = false, also = [] }) {
  const { rows: [hit] } = await c.query(
    `INSERT INTO milestones_hit (key, rule, user_id, source_ref) VALUES ($1,$2,$3,$4) ON CONFLICT (key) DO NOTHING RETURNING key`,
    [key, rule, userId, sourceRef]);
  if (!hit) return null;
  for (const k of also) {
    await c.query(`INSERT INTO milestones_hit (key, rule, user_id, source_ref) VALUES ($1,$2,$3,$4) ON CONFLICT (key) DO NOTHING`,
      [k, rule, userId, sourceRef]);
  }
  const { rows: [p] } = await c.query(
    `INSERT INTO feed_posts (author_id, kind, title, body, subject_id, milestone, source_ref)
     VALUES (NULL, 'win', $1, $2, $3, $4, $5) RETURNING id`, [title, body, userId, rule, sourceRef]);
  await c.query('UPDATE milestones_hit SET post_id = $2 WHERE key = $1', [key, p.id]);
  const link = `/feed#${p.id}`;
  if (userId) {
    await notify.notify(c, { userId, type: 'feed_milestone', title: 'You’re on the team feed 🎉', body: title, link });
  }
  if (everyone) {
    const { rows } = await c.query('SELECT id FROM users WHERE is_active');
    for (const u of rows) await notify.notify(c, { userId: u.id, type: 'feed_milestone', title, link });
  }
  return p.id;
}

// Undo an upload: its milestone posts disappear and can be earned again.
async function undo(c, sourceRef) {
  const { rowCount } = await c.query('UPDATE feed_posts SET deleted_at = now() WHERE source_ref = $1 AND deleted_at IS NULL', [sourceRef]);
  await c.query('DELETE FROM milestones_hit WHERE source_ref = $1', [sourceRef]);
  return { removed: rowCount };
}

module.exports = { record, undo, first };
