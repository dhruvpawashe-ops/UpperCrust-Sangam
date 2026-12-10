'use strict';
const { SALES_IN } = require('../../middleware/rbac');
// Monthly targets vs actuals. Data-driven metrics compare the month's baseline NJ report
// with its latest report, so "actuals" can never be typed in by hand.
const db = require('../../db/pool');
const { targetMetrics } = require('../../config/business');
const metrics = require('../metrics/service');
const { audit } = require('../../lib/audit');
const { forbidden, notFound } = require('../../lib/errors');

const { monthEnd } = require('../../lib/dates');

async function teamUserIds(user) {
  if (['admin', 'head', 'management'].includes(user.role)) {
    return (await db.query(`SELECT id FROM users WHERE is_active AND role IN ${SALES_IN}`)).rows.map((r) => r.id);
  }
  if (user.role === 'branch_manager') {
    return (await db.query(`SELECT id FROM users WHERE is_active AND branch_id = $1 AND role IN ${SALES_IN}`,
      [user.branch_id])).rows.map((r) => r.id);
  }
  return [user.id];
}

async function assertCanManage(user, targetUserId) {
  if (['admin', 'head', 'management'].includes(user.role)) return;
  if (user.role === 'branch_manager') {
    const { rows: [u] } = await db.query('SELECT branch_id FROM users WHERE id = $1', [targetUserId]);
    if (u && u.branch_id === user.branch_id) return;
  }
  throw forbidden('You cannot set targets for this user');
}

async function upsert(user, { userId, periodStart, metric, targetValue }, ctx) {
  await assertCanManage(user, userId);
  const { rows: [t] } = await db.query(
    `INSERT INTO targets (user_id, period_start, metric, target_value, created_by) VALUES ($1,$2,$3,$4,$5)
     ON CONFLICT (user_id, period_start, metric) DO UPDATE SET target_value = EXCLUDED.target_value, created_by = EXCLUDED.created_by
     RETURNING *`, [userId, periodStart, metric, targetValue, user.id]);
  await audit(db, { ...ctx, action: 'set_target', entity: 'target', entityId: t.id, after: t });
  return t;
}

async function remove(user, id, ctx) {
  const { rows: [t] } = await db.query('SELECT * FROM targets WHERE id = $1', [id]);
  if (!t) throw notFound('Target not found');
  await assertCanManage(user, t.user_id);
  await db.query('DELETE FROM targets WHERE id = $1', [id]);
  await audit(db, { ...ctx, action: 'delete', entity: 'target', entityId: id, before: t });
}

async function progress(user, periodStart) {
  const ids = await teamUserIds(user);
  const labels = Object.fromEntries(targetMetrics.map((m) => [m, metrics.METRICS[m].label]));
  if (!ids.length) return { periodStart, basis: null, metrics: labels, rows: [] };
  const [{ rows: users }, { rows: targets }, act] = await Promise.all([
    db.query('SELECT id, full_name, role FROM users WHERE id = ANY($1) ORDER BY full_name', [ids]),
    db.query('SELECT id, user_id, metric, target_value FROM targets WHERE user_id = ANY($1) AND period_start = $2', [ids, periodStart]),
    metrics.compute(ids, periodStart, monthEnd(periodStart)),
  ]);
  const rows = users.map((u) => ({
    userId: u.id, name: u.full_name,
    metrics: targetMetrics.map((m) => {
      const t = targets.find((x) => x.user_id === u.id && x.metric === m);
      const actual = act.values[u.id]?.[m] ?? null;
      return { metric: m, targetId: t?.id || null, target: t?.target_value ?? null, actual,
        pct: t && t.target_value > 0 && actual !== null ? Math.round((actual / t.target_value) * 100) : null };
    }),
  }));
  return { periodStart, basis: act.basis, metrics: labels, rows };
}

module.exports = { upsert, remove, progress, teamUserIds };
