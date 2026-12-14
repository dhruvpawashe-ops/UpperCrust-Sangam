'use strict';
const { SALES_IN } = require('../../middleware/rbac');
// Sales competitions among RMs. Progress is always computed from data (NJ reports + CRM),
// never typed in, and frozen into `results` when the contest ends.
const db = require('../../db/pool');
const metrics = require('../metrics/service');
const { notify } = require('../notifications/service');
const { audit } = require('../../lib/audit');
const { badRequest, notFound, conflict } = require('../../lib/errors');
const { todayIST, fyStart } = require('../../lib/dates');
const { contestMetrics } = require('../../config/business');
const milestones = require('../milestones/service');

const VIEW_ALL = ['admin', 'head', 'management'];

function phase(c, today = todayIST()) {
  if (c.status !== 'live') return c.status;
  if (today < c.start_date) return 'upcoming';
  if (today > c.end_date) return 'finishing';
  return 'running';
}

async function create(user, d, ctx) {
  if (!contestMetrics.includes(d.metric)) throw badRequest('This measure cannot be used for a contest');
  if (d.endDate < d.startDate) throw badRequest('End date must be after start date');
  if (d.endDate < todayIST()) throw badRequest('End date is in the past');
  if (metrics.METRICS[d.metric].source === 'nj' && ['net_sales', 'lumpsum'].includes(d.metric)
      && fyStart(d.startDate) !== fyStart(d.endDate)) {
    throw badRequest('Sales contests must start and end in the same financial year (NJ resets sales figures every April)');
  }
  return db.tx(async (c) => {
    let ids = d.participantIds;
    if (!ids?.length) {
      ids = (await c.query(`SELECT id FROM users WHERE is_active AND role IN ${SALES_IN}`)).rows.map((r) => r.id);
    } else {
      const ok = await c.query(`SELECT id FROM users WHERE is_active AND role IN ${SALES_IN} AND id = ANY($1)`, [ids]);
      if (ok.rowCount !== new Set(ids).size) throw badRequest('Participants must be active RMs or branch managers');
    }
    if (!ids.length) throw badRequest('There are no RMs to compete');
    const { rows: [k] } = await c.query(
      `INSERT INTO contests (title, description, metric, start_date, end_date, target_value, prize, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
      [d.title, d.description || null, d.metric, d.startDate, d.endDate, d.targetValue ?? null, d.prize || null, user.id]);
    await c.query('INSERT INTO contest_participants (contest_id, user_id) SELECT $1, unnest($2::uuid[])', [k.id, [...new Set(ids)]]);
    for (const uid of new Set(ids)) {
      await notify(c, { userId: uid, type: 'contest', link: `/contests/${k.id}`, dedupeKey: `contest:${k.id}`,
        title: `New contest: ${k.title}`, body: `${metrics.METRICS[k.metric].label} · ${k.start_date} to ${k.end_date}${k.prize ? ` · Prize: ${k.prize}` : ''}` });
    }
    await audit(c, { ...ctx, action: 'create', entity: 'contest', entityId: k.id, after: { ...k, participants: ids.length } });
    return k;
  });
}

async function visible(user, id) {
  const { rows: [k] } = await db.query(
    `SELECT k.*, u.full_name AS created_by_name FROM contests k JOIN users u ON u.id = k.created_by WHERE k.id = $1`, [id]);
  if (!k) throw notFound('Contest not found');
  if (!VIEW_ALL.includes(user.role)) {
    const p = await db.query('SELECT 1 FROM contest_participants WHERE contest_id = $1 AND user_id = $2', [id, user.id]);
    const branch = user.role === 'branch_manager' && (await db.query(
      `SELECT 1 FROM contest_participants cp JOIN users u ON u.id = cp.user_id WHERE cp.contest_id = $1 AND u.branch_id = $2`,
      [id, user.branch_id])).rowCount;
    if (!p.rowCount && !branch) throw notFound('Contest not found');
  }
  return k;
}

async function computeBoard(k) {
  const { rows: people } = await db.query(
    `SELECT u.id, u.full_name, b.name AS branch FROM contest_participants cp JOIN users u ON u.id = cp.user_id
       LEFT JOIN branches b ON b.id = u.branch_id WHERE cp.contest_id = $1`, [k.id]);
  const today = todayIST();
  const to = today < k.end_date ? today : k.end_date;
  const from = k.start_date;
  if (today < from) return { basis: null, rows: people.map((p) => ({ ...p, value: 0, rank: null, pct: null })) };
  const { basis, values } = await metrics.compute(people.map((p) => p.id), from, to);
  const rows = people.map((p) => {
    const v = values[p.id][k.metric];
    return { ...p, value: v, pct: k.target_value && v !== null ? Math.round((100 * v) / k.target_value) : null };
  }).sort((a, b) => (b.value ?? -Infinity) - (a.value ?? -Infinity));
  let rank = 0; let prev;
  rows.forEach((r, i) => { if (r.value !== prev) rank = i + 1; r.rank = r.value === null ? null : rank; prev = r.value; });
  return { basis, rows };
}

async function get(user, id) {
  const k = await visible(user, id);
  const board = k.status === 'completed' && k.results ? k.results : await computeBoard(k);
  return { contest: { ...k, phase: phase(k), metric_label: metrics.METRICS[k.metric].label, money: metrics.METRICS[k.metric].money },
    ...board, me: board.rows.find((r) => r.id === user.id) || null };
}

async function list(user) {
  const params = [];
  let where = 'TRUE';
  if (!VIEW_ALL.includes(user.role)) {
    params.push(user.id);
    where = `EXISTS (SELECT 1 FROM contest_participants cp WHERE cp.contest_id = k.id AND cp.user_id = $1)`;
    if (user.role === 'branch_manager') {
      params.push(user.branch_id);
      where = `(${where} OR EXISTS (SELECT 1 FROM contest_participants cp JOIN users u ON u.id = cp.user_id
                 WHERE cp.contest_id = k.id AND u.branch_id = $2))`;
    }
  }
  const { rows } = await db.query(
    `SELECT k.id, k.title, k.metric, k.start_date, k.end_date, k.target_value, k.prize, k.status, k.results,
            (SELECT count(*) FROM contest_participants cp WHERE cp.contest_id = k.id)::int AS participants
       FROM contests k WHERE ${where} ORDER BY (k.status = 'live') DESC, k.end_date DESC LIMIT 100`, params);
  // Live boards are cheap enough to compute for the handful of running contests.
  const out = [];
  for (const k of rows) {
    const board = k.status === 'completed' && k.results ? k.results : k.status === 'live' ? await computeBoard(k) : { rows: [] };
    out.push({ ...k, results: undefined, phase: phase(k), metric_label: metrics.METRICS[k.metric].label,
      money: metrics.METRICS[k.metric].money, leader: board.rows[0] || null, top: board.rows.slice(0, 3),
      me: board.rows.find((r) => r.id === user.id) || null });
  }
  return out;
}

async function finish(id, actor, ctx = {}) {
  return db.tx(async (c) => {
    const { rows: [k] } = await c.query('SELECT * FROM contests WHERE id = $1 FOR UPDATE', [id]);
    if (!k) throw notFound('Contest not found');
    if (k.status !== 'live') throw conflict(`Contest is already ${k.status}`);
    const board = await computeBoard(k);
    await c.query(`UPDATE contests SET status = 'completed', completed_at = now(), results = $2,
                     end_date = LEAST(end_date, $3::date) WHERE id = $1`,
      [id, JSON.stringify(board), todayIST()]);
    const winners = board.rows.filter((r) => r.rank === 1);
    const who = winners.map((w) => w.full_name).join(', ') || 'no one';
    await milestones.contestWon(c, k, winners);
    for (const r of board.rows) {
      await notify(c, { userId: r.id, type: 'contest', link: `/contests/${id}`, dedupeKey: `contest-end:${id}`,
        title: `${k.title} has ended`, body: r.rank === 1 ? 'You won! 🏆' : `Winner: ${who}. You finished #${r.rank ?? '—'}.` });
    }
    await notify(c, { userId: k.created_by, type: 'contest', link: `/contests/${id}`, dedupeKey: `contest-end:${id}`,
      title: `${k.title} has ended`, body: `Winner: ${who}` });
    await audit(c, { ...ctx, actorId: actor || null, action: 'complete', entity: 'contest', entityId: id, after: { winners: who } });
    return { id, winners };
  });
}

async function cancel(id, reason, ctx) {
  const { rows: [k] } = await db.query(
    `UPDATE contests SET status = 'cancelled', cancel_reason = $2, completed_at = now() WHERE id = $1 AND status = 'live' RETURNING id`,
    [id, reason]);
  if (!k) throw conflict('Only live contests can be cancelled');
  await audit(db, { ...ctx, action: 'cancel', entity: 'contest', entityId: id, after: { reason } });
}

// Daily job: close contests whose end date has passed.
async function closeEnded() {
  const { rows } = await db.query(`SELECT id FROM contests WHERE status = 'live' AND end_date < $1`, [todayIST()]);
  for (const r of rows) await finish(r.id, null);
  return { closed: rows.length };
}

const options = () => contestMetrics.map((m) => ({ code: m, label: metrics.METRICS[m].label, money: metrics.METRICS[m].money }));

module.exports = { create, get, list, finish, cancel, closeEnded, options };
