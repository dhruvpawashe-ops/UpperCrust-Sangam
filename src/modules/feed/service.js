'use strict';
// Team feed: anyone posts news, wins, firm events (with RSVPs) and client meetings others can join.
// Sangam itself posts milestones (author_id NULL, subject_id = the person celebrated); see modules/milestones.
// Reactions and comments on every post. Firm events notify everyone; the rest just appear in the feed.
const db = require('../../db/pool');
const notify = require('../notifications/service');
const { audit } = require('../../lib/audit');
const { forbidden, notFound } = require('../../lib/errors');

const MODERATORS = ['admin', 'head', 'management'];
const PAGE = 30;

// Posts newest first (pinned on top), each with its reactions, RSVPs and latest comments.
async function list(user, { before, kind } = {}) {
  const params = [user.id]; const w = ['p.deleted_at IS NULL'];
  if (kind === 'events') w.push(`p.kind IN ('event','client_meeting')`);
  else if (kind) { params.push(kind); w.push(`p.kind = $${params.length}`); }
  if (before) { params.push(before); w.push(`p.created_at < $${params.length}`); }
  const { rows } = await db.query(
    `SELECT p.id, p.kind, p.body, p.title, p.starts_at, p.place, p.client_name, p.pinned, p.created_at, p.author_id,
            a.full_name AS author, a.role AS author_role, p.milestone, p.subject_id, sj.full_name AS subject,
            coalesce((SELECT json_object_agg(x.reaction, x.n) FROM (SELECT reaction, count(*)::int AS n FROM feed_reactions r
                       WHERE r.post_id = p.id GROUP BY reaction) x), '{}') AS reactions,
            coalesce((SELECT json_agg(r.reaction) FROM feed_reactions r WHERE r.post_id = p.id AND r.user_id = $1), '[]') AS mine,
            coalesce((SELECT json_agg(json_build_object('id', u.id, 'name', u.full_name, 'answer', v.answer) ORDER BY v.updated_at)
                       FROM feed_rsvps v JOIN users u ON u.id = v.user_id WHERE v.post_id = p.id), '[]') AS rsvps,
            (SELECT v.answer FROM feed_rsvps v WHERE v.post_id = p.id AND v.user_id = $1) AS my_rsvp,
            (SELECT count(*)::int FROM feed_comments c WHERE c.post_id = p.id AND c.deleted_at IS NULL) AS comment_count,
            coalesce((SELECT json_agg(c ORDER BY c.created_at) FROM (
               SELECT c.id, c.body, c.created_at, c.author_id, u.full_name AS author FROM feed_comments c JOIN users u ON u.id = c.author_id
                WHERE c.post_id = p.id AND c.deleted_at IS NULL ORDER BY c.created_at DESC LIMIT 3) c), '[]') AS comments
       FROM feed_posts p LEFT JOIN users a ON a.id = p.author_id LEFT JOIN users sj ON sj.id = p.subject_id
      WHERE ${w.join(' AND ')}
      ORDER BY ${before ? '' : 'p.pinned DESC,'} p.created_at DESC LIMIT ${PAGE}`, params);
  return { rows, more: rows.length === PAGE };
}

// Events and client meetings from now on (and today's earlier ones), soonest first.
async function upcoming(user, days = 14) {
  const { rows } = await db.query(
    `SELECT p.id, p.kind, p.title, p.starts_at, p.place, p.client_name, a.full_name AS author,
            (SELECT count(*)::int FROM feed_rsvps v WHERE v.post_id = p.id AND v.answer = 'going') AS going,
            (SELECT v.answer FROM feed_rsvps v WHERE v.post_id = p.id AND v.user_id = $1) AS my_rsvp
       FROM feed_posts p LEFT JOIN users a ON a.id = p.author_id
      WHERE p.deleted_at IS NULL AND p.starts_at IS NOT NULL
        AND p.starts_at >= date_trunc('day', now() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata'
        AND p.starts_at < now() + make_interval(days => $2::int)
      ORDER BY p.starts_at LIMIT 20`, [user.id, days]);
  return rows;
}

async function load(id) {
  const { rows: [p] } = await db.query('SELECT * FROM feed_posts WHERE id = $1 AND deleted_at IS NULL', [id]);
  if (!p) throw notFound('Post not found');
  return p;
}

async function create(user, d, ctx) {
  return db.tx(async (c) => {
    const { rows: [p] } = await c.query(
      `INSERT INTO feed_posts (author_id, kind, body, title, starts_at, place, client_name)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
      [user.id, d.kind, d.body || null, d.title || null, d.startsAt || null, d.place || null, d.clientName || null]);
    if (d.kind === 'event') {
      const when = new Date(d.startsAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
      const { rows: people } = await c.query('SELECT id FROM users WHERE is_active AND id <> $1', [user.id]);
      for (const u of people) {
        await notify.notify(c, { userId: u.id, type: 'feed_event', title: `${d.title} · ${when}`,
          body: `${user.full_name} invited everyone — tap to say if you're coming`, link: `/feed#${p.id}` });
      }
    }
    await audit(c, { ...ctx, action: 'create', entity: 'feed_post', entityId: p.id, after: { kind: d.kind } });
    return p.id;
  });
}

async function remove(user, id, ctx) {
  const p = await load(id);
  if (p.author_id !== user.id && !MODERATORS.includes(user.role)) throw forbidden('Only the author or leadership can remove a post');
  await db.query('UPDATE feed_posts SET deleted_at = now() WHERE id = $1', [id]);
  await audit(db, { ...ctx, action: 'delete', entity: 'feed_post', entityId: id });
}

async function pin(user, id, pinned) {
  if (!MODERATORS.includes(user.role)) throw forbidden('Only leadership can pin posts');
  await load(id);
  await db.query('UPDATE feed_posts SET pinned = $2 WHERE id = $1', [id, pinned]);
}

// A reaction toggles: tap once to add, again to take it back.
async function react(user, id, reaction) {
  await load(id);
  const { rowCount } = await db.query('DELETE FROM feed_reactions WHERE post_id = $1 AND user_id = $2 AND reaction = $3', [id, user.id, reaction]);
  if (!rowCount) await db.query('INSERT INTO feed_reactions (post_id, user_id, reaction) VALUES ($1,$2,$3)', [id, user.id, reaction]);
  return { on: !rowCount };
}

async function rsvp(user, id, answer) {
  const p = await load(id);
  if (!p.starts_at) throw forbidden('Only events and meetings take RSVPs');
  await db.query(
    `INSERT INTO feed_rsvps (post_id, user_id, answer) VALUES ($1,$2,$3)
     ON CONFLICT (post_id, user_id) DO UPDATE SET answer = EXCLUDED.answer, updated_at = now()`, [id, user.id, answer]);
  // Someone offering to join a client meeting: tell the RM who posted it.
  if (p.kind === 'client_meeting' && answer === 'going' && p.author_id !== user.id) {
    await notify.notify(db, { userId: p.author_id, type: 'feed_join', title: `${user.full_name} can join your client meeting`,
      body: p.client_name || p.title, link: `/feed#${id}` });
  }
}

async function comment(user, id, body) {
  const p = await load(id);
  const { rows: [c] } = await db.query('INSERT INTO feed_comments (post_id, author_id, body) VALUES ($1,$2,$3) RETURNING id', [id, user.id, body]);
  // Comments on a milestone go to the person it celebrates; on any other post, to its author.
  const to = p.author_id || p.subject_id;
  if (to && to !== user.id) {
    await notify.notify(db, { userId: to, type: 'feed_comment', title: `${user.full_name} commented on ${p.author_id ? 'your post' : 'your milestone'}`,
      body: body.slice(0, 120), link: `/feed#${id}` });
  }
  return c.id;
}

async function comments(id) {
  await load(id);
  const { rows } = await db.query(
    `SELECT c.id, c.body, c.created_at, c.author_id, u.full_name AS author FROM feed_comments c JOIN users u ON u.id = c.author_id
      WHERE c.post_id = $1 AND c.deleted_at IS NULL ORDER BY c.created_at`, [id]);
  return rows;
}

async function removeComment(user, commentId) {
  const { rows: [c] } = await db.query('SELECT author_id FROM feed_comments WHERE id = $1 AND deleted_at IS NULL', [commentId]);
  if (!c) throw notFound('Comment not found');
  if (c.author_id !== user.id && !MODERATORS.includes(user.role)) throw forbidden();
  await db.query('UPDATE feed_comments SET deleted_at = now() WHERE id = $1', [commentId]);
}

module.exports = { list, upcoming, create, remove, pin, react, rsvp, comment, comments, removeComment };
