'use strict';
const db = require('../../db/pool');
const { scopeOf } = require('../../middleware/rbac');
const { assertInvestorAccess } = require('../investors/access');
const { audit } = require('../../lib/audit');
const { forbidden, notFound } = require('../../lib/errors');

// Who may assign work to whom.
async function assertCanAssign(user, assigneeId) {
  if (assigneeId === user.id) return;
  const { rows: [a] } = await db.query('SELECT id, branch_id, role, is_active FROM users WHERE id = $1', [assigneeId]);
  if (!a || !a.is_active) throw notFound('Assignee not found');
  if (['admin', 'head', 'management', 'ops_manager'].includes(user.role)) return;
  if (user.role === 'branch_manager' && a.branch_id === user.branch_id) return;
  throw forbidden('You can only assign tasks to yourself');
}

function visibility(user, params) {
  const s = scopeOf(user);
  if (s === 'all') return 'TRUE';
  params.push(user.id);
  const me = `$${params.length}`;
  if (s === 'branch') { params.push(user.branch_id); return `(au.branch_id = $${params.length} OR t.assigned_to = ${me} OR t.created_by = ${me})`; }
  return `(t.assigned_to = ${me} OR t.created_by = ${me})`;
}

async function list(user, f) {
  const params = [];
  const w = [visibility(user, params)];
  if (f.view === 'mine') { params.push(user.id); w.push(`t.assigned_to = $${params.length}`); }
  if (f.view === 'delegated') { params.push(user.id); w.push(`t.created_by = $${params.length} AND t.assigned_to <> $${params.length}`); }
  if (f.assigneeId) { params.push(f.assigneeId); w.push(`t.assigned_to = $${params.length}`); }
  w.push(f.status === 'closed' ? `t.status IN ('done','cancelled')` : `t.status IN ('open','in_progress')`);
  if (f.overdue) w.push('t.due_at < now()');
  const { rows } = await db.query(
    `SELECT t.id, t.title, t.description, t.priority, t.status, t.due_at, t.completed_at, t.escalated_at,
            t.assigned_to, au.full_name AS assignee, cu.full_name AS created_by_name,
            i.id AS investor_id, i.name AS investor, l.id AS lead_id, l.name AS lead, t.opportunity_id,
            (t.due_at < now() AND t.status IN ('open','in_progress')) AS overdue
       FROM tasks t JOIN users au ON au.id = t.assigned_to LEFT JOIN users cu ON cu.id = t.created_by
       LEFT JOIN investors i ON i.id = t.investor_id LEFT JOIN leads l ON l.id = t.lead_id
      WHERE ${w.join(' AND ')}
      ORDER BY t.due_at, CASE t.priority WHEN 'critical' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END
      LIMIT 500`, params);
  return rows;
}

async function create(user, d, ctx) {
  const assignee = d.assignedTo || user.id;
  await assertCanAssign(user, assignee);
  if (d.investorId) await assertInvestorAccess(user, d.investorId);
  const { rows: [t] } = await db.query(
    `INSERT INTO tasks (title, description, priority, due_at, assigned_to, created_by, investor_id)
     VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
    [d.title, d.description || null, d.priority, d.dueAt, assignee, user.id, d.investorId || null]);
  await audit(db, { ...ctx, action: 'create', entity: 'task', entityId: t.id, after: t });
  if (assignee !== user.id) {
    await require('../notifications/service').notify(db, { userId: assignee, type: 'task',
      title: `New task from ${user.full_name}: ${t.title}`, link: '#/tasks' });
  }
  return t;
}

async function update(user, id, d, ctx) {
  const params = [id];
  const { rows: [t] } = await db.query(
    `SELECT t.* FROM tasks t JOIN users au ON au.id = t.assigned_to WHERE t.id = $1 AND ${visibility(user, params)}`, params);
  if (!t) throw notFound('Task not found');
  if (d.assignedTo && d.assignedTo !== t.assigned_to) await assertCanAssign(user, d.assignedTo);
  const sets = []; const p = [id];
  const add = (col, v) => { p.push(v); sets.push(`${col} = $${p.length}`); };
  if (d.title !== undefined) add('title', d.title);
  if (d.description !== undefined) add('description', d.description);
  if (d.priority !== undefined) add('priority', d.priority);
  if (d.dueAt !== undefined) add('due_at', d.dueAt);
  if (d.assignedTo !== undefined) add('assigned_to', d.assignedTo);
  if (d.status !== undefined) {
    add('status', d.status);
    sets.push(`completed_at = ${['done', 'cancelled'].includes(d.status) ? 'now()' : 'NULL'}`);
  }
  if (!sets.length) return t;
  const { rows: [after] } = await db.query(`UPDATE tasks SET ${sets.join(', ')}, updated_at = now() WHERE id = $1 RETURNING *`, p);
  await audit(db, { ...ctx, action: 'update', entity: 'task', entityId: id,
    before: { status: t.status, due_at: t.due_at, assigned_to: t.assigned_to },
    after: { status: after.status, due_at: after.due_at, assigned_to: after.assigned_to } });
  return after;
}

module.exports = { list, create, update };
