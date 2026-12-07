'use strict';
// Everything that happened in the business, newest first — for the head's activity log.
const db = require('../../db/pool');

const SOURCES = {
  interaction: `SELECT a.occurred_at AS at, 'interaction' AS kind, a.created_by AS actor_id, a.type AS sub,
      a.subject AS title, i.name AS subject_name, '#/investors/' || i.id AS link
    FROM activities a LEFT JOIN investors i ON i.id = a.investor_id
    WHERE a.occurred_at >= now() - make_interval(days => $1)
      AND NOT EXISTS (SELECT 1 FROM quarterly_reviews qr WHERE qr.activity_id = a.id)`,
  review: `SELECT r.created_at AS at, 'review' AS kind, r.rm_user_id AS actor_id, r.mode AS sub,
      'Quarterly review ' || r.quarter || CASE WHEN r.satisfaction IS NOT NULL THEN ' · satisfaction ' || r.satisfaction || '/5' ELSE '' END AS title,
      i.name AS subject_name, '#/reviews/' || r.id AS link
    FROM quarterly_reviews r JOIN investors i ON i.id = r.investor_id
    WHERE r.created_at >= now() - make_interval(days => $1)`,
  ticket: `SELECT e.created_at AS at, 'ticket' AS kind, e.actor_id, e.event AS sub,
      t.number || ' ' || replace(e.event, '_', ' ') || coalesce(' → ' || replace(e.to_status, '_', ' '), '') || ' · ' || t.subject AS title,
      i.name AS subject_name, '#/tickets/' || t.id AS link
    FROM ticket_events e JOIN tickets t ON t.id = e.ticket_id LEFT JOIN investors i ON i.id = t.investor_id
    WHERE e.created_at >= now() - make_interval(days => $1) AND e.event IN ('created','status','reopened','sla_breached','escalated','assigned')`,
  conversion: `SELECT o.closed_at AS at, 'conversion' AS kind, coalesce(o.closed_by, o.owner_user_id) AS actor_id,
      CASE WHEN o.system_closed THEN 'verified' ELSE 'by_rm' END AS sub, o.title, i.name AS subject_name, '#/investors/' || i.id AS link
    FROM opportunities o JOIN investors i ON i.id = o.investor_id
    WHERE o.status = 'converted' AND o.closed_at >= now() - make_interval(days => $1)`,
  lead: `SELECT l.stage_changed_at AS at, 'lead' AS kind, l.owner_user_id AS actor_id, l.stage AS sub,
      'Lead ' || l.stage AS title, l.name AS subject_name, '#/leads' AS link
    FROM leads l WHERE l.stage IN ('won','lost') AND l.stage_changed_at >= now() - make_interval(days => $1)`,
  import: `SELECT b.committed_at AS at, 'import' AS kind, b.committed_by AS actor_id, 'nj' AS sub,
      'NJ report ' || to_char(b.as_on_date, 'DD Mon YYYY') || ' loaded' AS title, NULL AS subject_name, '#/imports' AS link
    FROM import_batches b WHERE b.status = 'committed' AND b.committed_at >= now() - make_interval(days => $1)`,
  contest: `SELECT k.created_at AS at, 'contest' AS kind, k.created_by AS actor_id, k.status AS sub,
      'Contest launched: ' || k.title AS title, NULL AS subject_name, '#/contests/' || k.id AS link
    FROM contests k WHERE k.created_at >= now() - make_interval(days => $1)`,
};

async function feed({ days = 7, kind, userId, limit = 200 }) {
  const parts = kind ? [SOURCES[kind]] : Object.values(SOURCES);
  const params = [days];
  let filter = '';
  if (userId) { params.push(userId); filter = `WHERE f.actor_id = $${params.length}`; }
  params.push(limit);
  const { rows } = await db.query(
    `SELECT f.*, u.full_name AS actor, u.role AS actor_role
       FROM (${parts.join(' UNION ALL ')}) f LEFT JOIN users u ON u.id = f.actor_id
      ${filter} ORDER BY f.at DESC LIMIT $${params.length}`, params);
  const { rows: counts } = await db.query(
    `SELECT kind, count(*)::int AS n FROM (${Object.values(SOURCES).join(' UNION ALL ')}) f GROUP BY kind`, [days]);
  return { rows, counts: Object.fromEntries(counts.map((c) => [c.kind, c.n])) };
}

module.exports = { feed, KINDS: Object.keys(SOURCES) };
