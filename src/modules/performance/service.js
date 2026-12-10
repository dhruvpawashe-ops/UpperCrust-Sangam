'use strict';
const { SALES_IN, canViewRm } = require('../../middleware/rbac');
// A person's results over any time horizon, compared with the previous period and the team.
const db = require('../../db/pool');
const metrics = require('../metrics/service');
const { forbidden, notFound, badRequest } = require('../../lib/errors');
const { todayIST, addDays, monthStart, fyQuarter, quarterFromCode, prevQuarter, fyStart } = require('../../lib/dates');

function range(horizon, from, to) {
  const t = todayIST();
  switch (horizon) {
    case 'this_month': return { from: monthStart(t), to: t, label: 'This month' };
    case 'last_month': { const e = addDays(monthStart(t), -1); return { from: monthStart(e), to: e, label: 'Last month' }; }
    case 'this_quarter': { const q = fyQuarter(t); return { from: q.start, to: t, label: q.label }; }
    case 'last_quarter': { const q = quarterFromCode(prevQuarter(fyQuarter(t).code)); return { from: q.start, to: q.end, label: q.label }; }
    case 'fy_to_date': return { from: fyStart(t), to: t, label: 'Financial year to date' };
    case 'last_30': return { from: addDays(t, -29), to: t, label: 'Last 30 days' };
    case 'last_90': return { from: addDays(t, -89), to: t, label: 'Last 90 days' };
    case 'custom':
      if (!from || !to || from > to) throw badRequest('Pick a valid date range');
      return { from, to: to > t ? t : to, label: `${from} to ${to}` };
    default: throw badRequest('Unknown period');
  }
}

const days = (a, b) => Math.round((new Date(b) - new Date(a)) / 86400000) + 1;

async function assertCanView(viewer, userId) {
  const { rows: [u] } = await db.query('SELECT id, full_name, role, branch_id FROM users WHERE id = $1', [userId]);
  if (!u) throw notFound('Person not found');
  if (viewer.id === userId || ['admin', 'head', 'management'].includes(viewer.role)) return u;
  if (viewer.role === 'branch_manager' && u.branch_id === viewer.branch_id) return u;
  if (canViewRm(viewer, userId)) return u;
  throw forbidden('You can only see your own performance');
}

async function get(viewer, { userId, horizon, from, to }) {
  const who = await assertCanView(viewer, userId || viewer.id);
  const cur = range(horizon, from, to);
  const len = days(cur.from, cur.to);
  const prev = { from: addDays(cur.from, -len), to: addDays(cur.from, -1) };
  const { rows: team } = await db.query(`SELECT id FROM users WHERE is_active AND role IN ${SALES_IN}`);
  const teamIds = [...new Set([...team.map((t) => t.id), who.id])];

  const [now, before] = await Promise.all([metrics.compute(teamIds, cur.from, cur.to), metrics.compute([who.id], prev.from, prev.to)]);
  const keys = Object.keys(metrics.METRICS);
  const rows = keys.map((k) => {
    const all = teamIds.map((id) => now.values[id][k]).filter((v) => v !== null);
    const mine = now.values[who.id][k];
    const sorted = [...all].sort((a, b) => b - a);
    return {
      metric: k, label: metrics.METRICS[k].label, money: metrics.METRICS[k].money, source: metrics.METRICS[k].source,
      value: mine, previous: before.values[who.id][k],
      teamAvg: all.length ? all.reduce((a, b) => a + b, 0) / all.length : null,
      // No rank for an empty score — "#1 of 17" with zero would mislead.
      rank: !mine ? null : sorted.indexOf(mine) + 1, of: all.length,
    };
  });

  const { rows: trend } = await db.query(
    `SELECT s.as_on_date, sum(s.total_aum) AS aum, sum(s.live_sip) AS sip, count(*) FILTER (WHERE s.total_aum > 0 OR s.live_sip > 0)::int AS clients
       FROM investor_snapshots s JOIN import_batches b ON b.id = s.batch_id AND b.status = 'committed'
      WHERE s.owner_user_id = $1 GROUP BY s.as_on_date ORDER BY s.as_on_date DESC LIMIT 26`, [who.id]);
  return { user: who, period: { ...cur, days: len }, previousPeriod: prev, basis: now.basis, metrics: rows, trend: trend.reverse() };
}

module.exports = { get, range };
