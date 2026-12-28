'use strict';
// What is behind a milestone post (admin only): the clients, amounts and figures that made it.
// Worked out from the post's own source (the upload or the day it came from), so posts made before this
// existed have details too.
const db = require('../../db/pool');
const { notFound } = require('../../lib/errors');
const { effective } = require('./settings');
const metrics = require('../metrics/service');
const { monthEnd } = require('../../lib/dates');

const EVENT_LABEL = {
  sip_started: 'New SIP', sip_increased: 'SIP increased', fresh_investment: 'Fresh investment', new_investor: 'New client',
};
const BIG_EVENTS = {
  big_sip: ['sip_started', 'sip_increased'], big_investment: ['fresh_investment'], big_client: ['new_investor'],
};
const MARK_FIELD = { rm_aum: 'total_aum', rm_sip_book: 'live_sip', firm_aum: 'total_aum', firm_sip: 'live_sip' };

const col = (key, label, type = 'text') => ({ key, label, type });
const fmt = (v) => `₹${Math.round(Number(v) || 0).toLocaleString('en-IN')}`;
const day = (ymd) => (ymd ? new Date(`${ymd}T00:00:00Z`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '—');
const num = (v) => (v === null || v === undefined || v === '' ? null : Number(v));

async function batchOf(sourceRef) {
  const m = /^nj:(.+)$/.exec(sourceRef || '');
  if (!m) return null;
  const { rows: [b] } = await db.query('SELECT id, as_on_date, committed_at, source, file_name FROM import_batches WHERE id = $1', [m[1]]);
  return b || null;
}

// The NJ report loaded before this one, the one the milestone was measured against.
async function previousOf(b) {
  const { rows: [p] } = await db.query(
    `SELECT id, as_on_date FROM import_batches WHERE status IN ('committed','superseded') AND id <> $1
        AND (as_on_date < $2 OR (as_on_date = $2 AND committed_at < $3))
      ORDER BY as_on_date DESC, committed_at DESC LIMIT 1`, [b.id, b.as_on_date, b.committed_at]);
  return p || null;
}

async function bigBusiness(post, b) {
  const S = await effective(db);
  const min = S[post.milestone]?.steps?.[0] || 0;
  const { rows } = await db.query(
    `SELECT i.id AS investor_id, i.name AS client, e.event_type, e.old_value, e.new_value,
            coalesce(e.amount, s.total_aum)::float AS amount, s.total_aum::float AS aum, s.live_sip::float AS sip
       FROM investor_events e JOIN investors i ON i.id = e.investor_id
       JOIN investor_snapshots s ON s.batch_id = e.batch_id AND s.investor_id = e.investor_id
      WHERE e.batch_id = $1 AND e.event_type = ANY($2) AND s.owner_user_id = $3 AND coalesce(e.amount, s.total_aum) >= $4
      ORDER BY amount DESC`, [b.id, BIG_EVENTS[post.milestone], post.subject_id, min]);
  const sipLike = post.milestone === 'big_sip';
  return {
    summary: [['Clients', rows.length], ['Total', rows.reduce((a, r) => a + r.amount, 0), 'money'], ['NJ report as of', b.as_on_date, 'date']],
    columns: [col('client', 'Client', 'client'), col('what', 'What'), col('amount', sipLike ? 'Amount / month' : 'Amount', 'money'),
      ...(sipLike ? [col('change', 'SIP before → after')] : []), ...(sipLike ? [] : [col('sip', 'Live SIP now', 'money')]), col('aum', 'AUM now', 'money')],
    rows: rows.map((r) => ({ ...r, what: EVENT_LABEL[r.event_type] || r.event_type,
      change: r.event_type === 'sip_increased' && r.old_value ? `${fmt(r.old_value)} → ${fmt(r.new_value)}` : null })),
    note: `Counted from the NJ report of ${day(b.as_on_date)}, against the report before it. Only amounts of at least ${fmt(min)} count.`,
  };
}

// A person's book crossing a mark: the figure before and after, and the clients who moved it most.
async function rmMark(post, b) {
  const prev = await previousOf(b);
  const field = MARK_FIELD[post.milestone];
  if (post.milestone === 'rm_clients') return rmClients(post, b, prev);
  const { rows } = await db.query(
    `SELECT i.id AS investor_id, i.name AS client, coalesce(p.${field}, 0)::float AS before, n.${field}::float AS after,
            (n.${field} - coalesce(p.${field}, 0))::float AS change
       FROM investor_snapshots n JOIN investors i ON i.id = n.investor_id
       LEFT JOIN investor_snapshots p ON p.batch_id = $2 AND p.investor_id = n.investor_id
      WHERE n.batch_id = $1 AND n.owner_user_id = $3`, [b.id, prev?.id || null, post.subject_id]);
  const before = rows.reduce((a, r) => a + r.before, 0); const after = rows.reduce((a, r) => a + r.after, 0);
  const movers = rows.filter((r) => r.change > 0).sort((a, z) => z.change - a.change).slice(0, 15);
  return {
    summary: [['Before', before, 'money'], ['After', after, 'money'], ['Change', after - before, 'money'], ['NJ report as of', b.as_on_date, 'date']],
    columns: [col('client', 'Client', 'client'), col('before', 'Before', 'money'), col('after', 'After', 'money'), col('change', 'Added', 'money')],
    rows: movers,
    note: `Same clients compared in the reports of ${day(prev?.as_on_date)} and ${day(b.as_on_date)}; the top ${movers.length} by growth are listed.`,
  };
}

async function rmClients(post, b, prev) {
  const { rows } = await db.query(
    `SELECT i.id AS investor_id, i.name AS client, n.total_aum::float AS aum, n.live_sip::float AS sip
       FROM investor_snapshots n JOIN investors i ON i.id = n.investor_id
       LEFT JOIN investor_snapshots p ON p.batch_id = $2 AND p.investor_id = n.investor_id
      WHERE n.batch_id = $1 AND n.owner_user_id = $3 AND (n.total_aum > 0 OR n.live_sip > 0)
        AND (p.investor_id IS NULL OR NOT (p.total_aum > 0 OR p.live_sip > 0))
      ORDER BY n.total_aum DESC`, [b.id, prev?.id || null, post.subject_id]);
  return {
    summary: [['Clients added', rows.length], ['NJ report as of', b.as_on_date, 'date']],
    columns: [col('client', 'Client', 'client'), col('aum', 'AUM', 'money'), col('sip', 'Live SIP', 'money')],
    rows, note: `Clients with money invested in the report of ${day(b.as_on_date)} who had none in the report before.`,
  };
}

async function firmMark(post, b) {
  const prev = await previousOf(b);
  const field = MARK_FIELD[post.milestone];
  const { rows } = await db.query(
    `SELECT u.full_name AS person, coalesce(sum(p.${field}), 0)::float AS before, sum(n.${field})::float AS after
       FROM investor_snapshots n LEFT JOIN investor_snapshots p ON p.batch_id = $2 AND p.investor_id = n.investor_id
       LEFT JOIN users u ON u.id = n.owner_user_id
      WHERE n.batch_id = $1 GROUP BY u.full_name`, [b.id, prev?.id || null]);
  const before = rows.reduce((a, r) => a + r.before, 0); const after = rows.reduce((a, r) => a + r.after, 0);
  const list = rows.map((r) => ({ ...r, person: r.person || 'Not mapped to anyone', change: r.after - r.before }))
    .filter((r) => r.change > 0).sort((a, z) => z.change - a.change);
  return {
    summary: [['Before', before, 'money'], ['After', after, 'money'], ['Change', after - before, 'money'], ['NJ report as of', b.as_on_date, 'date']],
    columns: [col('person', 'Person'), col('before', 'Before', 'money'), col('after', 'After', 'money'), col('change', 'Added', 'money')],
    rows: list, note: `Who grew it, comparing the reports of ${day(prev?.as_on_date)} and ${day(b.as_on_date)}.`,
  };
}

async function targetHit(post) {
  const { rows: keys } = await db.query('SELECT key FROM milestones_hit WHERE post_id = $1', [post.id]);
  const period = keys[0]?.key.split(':')[2];
  if (!period) return null;
  const { rows: targets } = await db.query(
    'SELECT metric, target_value::float AS target FROM targets WHERE user_id = $1 AND period_start = $2 AND target_value > 0', [post.subject_id, period]);
  const { values } = await metrics.compute([post.subject_id], period, monthEnd(period));
  const mine = values[post.subject_id] || {};
  return {
    summary: [['Month', period, 'month']],
    columns: [col('metric', 'Target'), col('target', 'Target value', 'auto'), col('actual', 'Done so far', 'auto'), col('pct', '% done', 'pct')],
    rows: targets.map((t) => {
      const actual = num(mine[t.metric]);
      const m = metrics.METRICS[t.metric] || { label: t.metric };
      return { metric: m.label, money: m.money, target: t.target, actual, pct: actual === null ? null : (100 * actual) / t.target };
    }),
    note: 'Figures as they stand now for that month.',
  };
}

async function cleanSipMonth(post) {
  const { rows: keys } = await db.query('SELECT key FROM milestones_hit WHERE post_id = $1', [post.id]);
  const month = keys[0]?.key.split(':')[2];
  if (!month) return null;
  const { rows } = await db.query(
    `SELECT i.id AS investor_id, i.name AS client, count(*)::int AS instalments, sum(t.amount)::float AS amount
       FROM sip_txns t JOIN investors i ON i.id = t.investor_id
      WHERE t.is_sip AND t.txn_date BETWEEN $1 AND $2 AND i.owner_user_id = $3 AND t.status = 'processed'
      GROUP BY i.id ORDER BY amount DESC`, [month, monthEnd(month), post.subject_id]);
  return {
    summary: [['Clients', rows.length], ['Instalments', rows.reduce((a, r) => a + r.instalments, 0)], ['Collected', rows.reduce((a, r) => a + r.amount, 0), 'money']],
    columns: [col('client', 'Client', 'client'), col('instalments', 'Instalments', 'num'), col('amount', 'Amount', 'money')],
    rows, note: `Every SIP instalment of this person's clients in ${new Date(`${month}T00:00:00Z`).toLocaleString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' })} that went through.`,
  };
}

async function reviewsDone(post) {
  const { rows: keys } = await db.query('SELECT key FROM milestones_hit WHERE post_id = $1', [post.id]);
  const quarter = keys[0]?.key.split(':')[2];
  const { rows } = await db.query(
    `SELECT i.id AS investor_id, i.name AS client, max(rc.meeting_date) AS reviewed_on
       FROM investors i JOIN review_coverage rc ON rc.investor_id = i.id AND rc.quarter = $2
      WHERE i.owner_user_id = $1 AND i.in_latest_feed GROUP BY i.id ORDER BY i.name`, [post.subject_id, quarter]);
  return {
    summary: [['Quarter', quarter], ['Clients reviewed', rows.length]],
    columns: [col('client', 'Client', 'client'), col('reviewed_on', 'Reviewed on', 'date')], rows, note: null,
  };
}

async function forPost(id) {
  const { rows: [post] } = await db.query(
    `SELECT p.id, p.title, p.milestone, p.subject_id, p.source_ref, p.created_at, u.full_name AS subject
       FROM feed_posts p LEFT JOIN users u ON u.id = p.subject_id WHERE p.id = $1 AND p.milestone IS NOT NULL`, [id]);
  if (!post) throw notFound('Milestone not found');
  const head = { title: post.title, rule: post.milestone, person: post.subject, posted: post.created_at };
  const b = await batchOf(post.source_ref);
  let d = null;
  if (BIG_EVENTS[post.milestone] && b) d = await bigBusiness(post, b);
  else if (['rm_aum', 'rm_sip_book', 'rm_clients'].includes(post.milestone) && b) d = await rmMark(post, b);
  else if (['firm_aum', 'firm_sip'].includes(post.milestone) && b) d = await firmMark(post, b);
  else if (post.milestone === 'target_hit') d = await targetHit(post);
  else if (post.milestone === 'clean_sip_month') d = await cleanSipMonth(post);
  else if (post.milestone === 'reviews_done') d = await reviewsDone(post);
  return { ...head, ...(d || { summary: [], columns: [], rows: [], note: 'Nothing more to show for this one.' }) };
}

module.exports = { forPost };
