'use strict';
const db = require('../../db/pool');
const { scopeFilter } = require('../../middleware/rbac');
const { assertInvestorAccess } = require('../investors/access');
const { audit } = require('../../lib/audit');
const { notFound, badRequest } = require('../../lib/errors');
const { addDays, todayIST } = require('../../lib/dates');
const { DUE_DAYS } = require('./rules');

const scopeSql = (user, params) =>
  scopeFilter(user, params, { ownerCol: 'o.owner_user_id', branchCol: 'ou.branch_id' });

async function list(user, f) {
  const params = [];
  const w = [scopeSql(user, params)];
  const statuses = f.status === 'closed' ? ['converted', 'lost', 'expired', 'dismissed'] : ['open', 'in_progress'];
  params.push(statuses); w.push(`o.status = ANY($${params.length})`);
  if (f.kind) { params.push(f.kind); w.push(`o.kind = $${params.length}`); }
  if (f.priority) { params.push(f.priority); w.push(`o.priority = $${params.length}`); }
  if (f.ownerId) { params.push(f.ownerId); w.push(`o.owner_user_id = $${params.length}`); }
  if (f.overdue) w.push('o.due_date < current_date');
  if (f.untouched) w.push('o.first_action_at IS NULL');
  const from = `FROM opportunities o JOIN investors i ON i.id = o.investor_id
                LEFT JOIN users ou ON ou.id = o.owner_user_id`;
  // The type breakdown ignores the type filter so the chart keeps every bar while one is selected.
  const whereAllTypes = w.join(' AND ');
  if (f.type) { params.push(f.type); w.push(`o.type = $${params.length}`); }
  const where = w.join(' AND ');
  const { rows: [agg] } = await db.query(
    `SELECT count(*)::int AS total, coalesce(sum(o.potential_value),0) AS value,
            count(*) FILTER (WHERE o.due_date < current_date AND o.status IN ('open','in_progress'))::int AS overdue,
            count(*) FILTER (WHERE o.first_action_at IS NULL)::int AS untouched
       ${from} WHERE ${where}`, params);
  const { rows: byType } = await db.query(
    `SELECT o.type, o.kind, count(*)::int AS n, coalesce(sum(o.potential_value),0) AS value
       ${from} WHERE ${whereAllTypes} GROUP BY o.type, o.kind ORDER BY n DESC`, f.type ? params.slice(0, -1) : params);
  params.push(f.pageSize, (f.page - 1) * f.pageSize);
  const { rows } = await db.query(
    `SELECT o.id, o.type, o.kind, o.title, o.detail, o.potential_value, o.priority, o.status, o.due_date,
            o.first_action_at, o.created_at, o.closed_at, o.closed_reason, o.system_closed,
            i.id AS investor_id, i.name AS investor, i.tier, i.total_aum, ou.full_name AS owner
       ${from} WHERE ${where}
      ORDER BY o.priority, o.due_date, o.potential_value DESC NULLS LAST, o.id
      LIMIT $${params.length - 1} OFFSET $${params.length}`, params);
  return { ...agg, byType, page: f.page, pageSize: f.pageSize, rows };
}

async function getScoped(user, id, c = db) {
  const params = [id];
  const { rows } = await c.query(
    `SELECT o.* FROM opportunities o LEFT JOIN users ou ON ou.id = o.owner_user_id
      WHERE o.id = $1 AND ${scopeSql(user, params)}`, params);
  if (!rows[0]) throw notFound('Opportunity not found');
  return rows[0];
}

const TRANSITIONS = {
  open: ['in_progress', 'converted', 'lost', 'dismissed'],
  in_progress: ['open', 'converted', 'lost', 'dismissed'],
};

async function updateStatus(user, id, { status, reason }, ctx) {
  return db.tx(async (c) => {
    const o = await getScoped(user, id, c);
    if (!TRANSITIONS[o.status]?.includes(status)) throw badRequest(`Cannot move from ${o.status} to ${status}`);
    if (['lost', 'dismissed'].includes(status) && !reason) throw badRequest('Give a reason when closing as lost/dismissed');
    const closing = ['converted', 'lost', 'dismissed'].includes(status);
    const { rows: [after] } = await c.query(
      `UPDATE opportunities SET status = $2, first_action_at = COALESCE(first_action_at, now()),
              closed_at = CASE WHEN $3 THEN now() ELSE NULL END, closed_reason = $4,
              closed_by = CASE WHEN $3 THEN $5::uuid ELSE NULL END, system_closed = false, updated_at = now()
        WHERE id = $1 RETURNING *`, [id, status, closing, reason || null, user.id]);
    await audit(c, { ...ctx, action: 'status', entity: 'opportunity', entityId: id,
      before: { status: o.status }, after: { status, reason } });
    return after;
  });
}

async function createManual(user, data, ctx) {
  const inv = await assertInvestorAccess(user, data.investorId);
  const due = data.dueDate || addDays(todayIST(), DUE_DAYS[data.priority]);
  const { rows: [o] } = await db.query(
    `INSERT INTO opportunities (investor_id, type, kind, title, detail, potential_value, priority, owner_user_id,
                                source, due_date)
     VALUES ($1,'MANUAL',$2,$3,$4,$5,$6,$7,'manual',$8) RETURNING *`,
    [inv.id, data.kind, data.title, data.detail || null, data.potentialValue ?? null, data.priority,
     inv.owner_user_id || user.id, due]);
  await audit(db, { ...ctx, action: 'create', entity: 'opportunity', entityId: o.id, after: o });
  return o;
}

module.exports = { list, getScoped, updateStatus, createManual };
