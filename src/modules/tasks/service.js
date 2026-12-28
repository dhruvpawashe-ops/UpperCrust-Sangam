'use strict';
// Tasks: follow-ups for RMs, and the ops to-do, where work often arrives by word of mouth: who gave it and when,
// how far along it is, what it is waiting on, and a log of updates.
const db = require('../../db/pool');
const { scopeOf } = require('../../middleware/rbac');
const { assertInvestorAccess } = require('../investors/access');
const { audit } = require('../../lib/audit');
const { forbidden, notFound } = require('../../lib/errors');
const notify = require('../notifications/service');
const steps = require('./steps');
const repeat = require('./repeat');

const OPS = ['ops_manager', 'ops_executive'];
const TEAM_VIEWERS = ['admin', 'head', 'management', 'ops_manager'];
const linkFor = (role) => (OPS.includes(role) ? '/my-todo' : '/todo?tab=tasks');

// Who may assign work to whom.
async function assertCanAssign(user, assigneeId) {
  if (assigneeId === user.id) return;
  const { rows: [a] } = await db.query('SELECT id, branch_id, role, is_active FROM users WHERE id = $1', [assigneeId]);
  if (!a || !a.is_active) throw notFound('Assignee not found');
  if (['admin', 'head', 'management', 'ops_manager'].includes(user.role)) return;
  // Operations hand work to each other.
  if (OPS.includes(user.role) && OPS.includes(a.role)) return;
  if (user.role === 'branch_manager' && a.branch_id === user.branch_id) return;
  throw forbidden('You can only assign tasks to yourself');
}

function visibility(user, params) {
  const s = scopeOf(user);
  if (s === 'all') return 'TRUE';
  params.push(user.id);
  const me = `$${params.length}`;
  if (s === 'branch') { params.push(user.branch_id); return `(au.branch_id = $${params.length} OR t.assigned_to = ${me} OR t.created_by = ${me} OR t.given_by = ${me})`; }
  return `(t.assigned_to = ${me} OR t.created_by = ${me} OR t.given_by = ${me})`;
}

const SELECT = `SELECT t.id, t.title, t.description, t.priority, t.status, t.due_at, t.completed_at, t.escalated_at,
            t.assigned_to, au.full_name AS assignee, au.role AS assignee_role, cu.full_name AS created_by_name,
            t.given_by, coalesce(gu.full_name, t.given_by_name) AS given_by_label, t.given_by_name,
            to_char(t.given_on, 'YYYY-MM-DD') AS given_on, t.progress, t.waiting_on, t.created_at, t.updated_at, t.repeat,
            t.ticket_id, k.number AS ticket_number, k.subject AS ticket_subject,
            (SELECT count(*)::int FROM task_steps s WHERE s.task_id = t.id) AS steps_total,
            (SELECT count(*)::int FROM task_steps s WHERE s.task_id = t.id AND s.done_at IS NOT NULL) AS steps_done,
            i.id AS investor_id, i.name AS investor, l.id AS lead_id, l.name AS lead, t.opportunity_id,
            (t.due_at < now() AND t.status IN ('open','in_progress')) AS overdue,
            (SELECT count(*)::int FROM task_updates tu WHERE tu.task_id = t.id AND tu.note IS NOT NULL) AS notes
       FROM tasks t JOIN users au ON au.id = t.assigned_to LEFT JOIN users cu ON cu.id = t.created_by
       LEFT JOIN users gu ON gu.id = t.given_by LEFT JOIN tickets k ON k.id = t.ticket_id
       LEFT JOIN investors i ON i.id = t.investor_id LEFT JOIN leads l ON l.id = t.lead_id`;

async function list(user, f) {
  const params = [];
  const w = [visibility(user, params)];
  if (f.view === 'mine') { params.push(user.id); w.push(`t.assigned_to = $${params.length}`); }
  if (f.view === 'delegated') { params.push(user.id); w.push(`(t.created_by = $${params.length} OR t.given_by = $${params.length}) AND t.assigned_to <> $${params.length}`); }
  if (f.view === 'ops') {
    if (!TEAM_VIEWERS.includes(user.role)) throw forbidden('Only the ops manager and leadership see the whole ops team');
    w.push(`au.role IN ('ops_manager','ops_executive')`);
  }
  if (f.assigneeId) { params.push(f.assigneeId); w.push(`t.assigned_to = $${params.length}`); }
  w.push(f.status === 'closed' ? `t.status IN ('done','cancelled')` : `t.status IN ('open','in_progress')`);
  if (f.status === 'closed') w.push(`t.completed_at > now() - interval '60 days'`);
  if (f.overdue) w.push('t.due_at < now()');
  if (f.givenBy) { params.push(f.givenBy); w.push(`t.given_by = $${params.length}`); }
  if (f.q) {
    params.push(`%${f.q.toLowerCase()}%`);
    const q = `$${params.length}`;
    w.push(`(lower(t.title) LIKE ${q} OR lower(coalesce(t.description, '')) LIKE ${q} OR lower(coalesce(i.name, '')) LIKE ${q}
             OR lower(coalesce(gu.full_name, t.given_by_name, '')) LIKE ${q} OR lower(coalesce(k.number, '')) LIKE ${q})`);
  }
  const { rows } = await db.query(
    `${SELECT} WHERE ${w.join(' AND ')}
      ORDER BY ${f.status === 'closed' ? 't.completed_at DESC' : `t.due_at, CASE t.priority WHEN 'critical' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END`}
      LIMIT 500`, params);
  return rows;
}

async function load(user, id, c = db) {
  const params = [id];
  const { rows: [t] } = await c.query(`${SELECT} WHERE t.id = $1 AND ${visibility(user, params)}`, params);
  if (!t) throw notFound('Task not found');
  return t;
}

async function detail(user, id) {
  const t = await load(user, id);
  const stepList = await steps.list(db, id);
  const { rows: updates } = await db.query(
    `SELECT tu.id, tu.note, tu.status, tu.progress, tu.waiting_on, tu.created_at, u.full_name AS by
       FROM task_updates tu LEFT JOIN users u ON u.id = tu.user_id WHERE tu.task_id = $1 ORDER BY tu.created_at DESC`, [id]);
  return { ...t, updates, steps: stepList };
}

// The person who gave the task hears about it when it is noted down and when it is finished.
async function tellGiver(t, user, kind) {
  if (!t.given_by || t.given_by === user.id) return;
  const title = kind === 'noted' ? `${user.full_name} noted down your task` : `${user.full_name} finished your task`;
  await notify.notify(db, { userId: t.given_by, type: 'task', title, body: t.title, link: '/todo?tab=tasks' });
}

// A task can point at a ticket the person can open.
async function assertTicket(user, ticketId, c = db) {
  const params = [ticketId];
  const { visibility: canSee } = require('../tickets/service');
  const { rows: [k] } = await c.query(
    `SELECT t.id FROM tickets t LEFT JOIN users ru ON ru.id = t.rm_user_id LEFT JOIN users rb ON rb.id = t.raised_by
      WHERE t.id = $1 AND ${canSee(user, params)}`, params);
  if (!k) throw notFound('Ticket not found');
}

async function create(user, d, ctx) {
  const assignee = d.assignedTo || user.id;
  await assertCanAssign(user, assignee);
  if (d.investorId) await assertInvestorAccess(user, d.investorId);
  if (d.ticketId) await assertTicket(user, d.ticketId);
  if (d.givenBy) {
    const { rows: [g] } = await db.query('SELECT 1 FROM users WHERE id = $1', [d.givenBy]);
    if (!g) throw notFound('The person who gave the task was not found');
  }
  const t = await db.tx(async (c) => {
    const { rows: [row] } = await c.query(
      `INSERT INTO tasks (title, description, priority, due_at, assigned_to, created_by, investor_id, given_by, given_by_name, given_on,
                          repeat, ticket_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,coalesce($10::date, (now() AT TIME ZONE 'Asia/Kolkata')::date),$11,$12) RETURNING *`,
      [d.title, d.description || null, d.priority, d.dueAt, assignee, user.id, d.investorId || null,
       d.givenBy || null, d.givenBy ? null : d.givenByName || null, d.givenOn || null, d.repeat || null, d.ticketId || null]);
    if (d.steps?.length) await steps.add(c, row.id, d.steps);
    await audit(c, { ...ctx, action: 'create', entity: 'task', entityId: row.id, after: row });
    return row;
  });
  if (assignee !== user.id) {
    const { rows: [a] } = await db.query('SELECT role FROM users WHERE id = $1', [assignee]);
    await notify.notify(db, { userId: assignee, type: 'task', title: `New task from ${user.full_name}: ${t.title}`, link: linkFor(a.role) });
  }
  await tellGiver(t, user, 'noted');
  return t;
}

async function update(user, id, d, ctx) {
  return db.tx(async (c) => {
    const t = await load(user, id, c);
    if (d.assignedTo && d.assignedTo !== t.assigned_to) await assertCanAssign(user, d.assignedTo);
    if (d.investorId) await assertInvestorAccess(user, d.investorId);
    if (d.ticketId) await assertTicket(user, d.ticketId, c);
    // Progress and status move together: done means 100%; progress on an open task means it has started.
    if (d.status === 'done' && d.progress === undefined) d.progress = 100;
    if (d.progress > 0 && d.status === undefined && t.status === 'open') d.status = 'in_progress';
    if (d.progress === 100 && d.status === undefined && t.status !== 'done') d.status = 'done';
    if (['open', 'in_progress'].includes(d.status) && t.progress === 100 && d.progress === undefined) d.progress = 90;
    const sets = []; const p = [id];
    const add = (col, v) => { p.push(v); sets.push(`${col} = $${p.length}`); };
    const map = { title: 'title', description: 'description', priority: 'priority', dueAt: 'due_at', assignedTo: 'assigned_to',
      progress: 'progress', waitingOn: 'waiting_on', givenOn: 'given_on', repeat: 'repeat', investorId: 'investor_id', ticketId: 'ticket_id' };
    for (const [k, col] of Object.entries(map)) if (d[k] !== undefined) add(col, d[k] === '' ? null : d[k]);
    if (d.givenBy !== undefined || d.givenByName !== undefined) {
      add('given_by', d.givenBy || null);
      add('given_by_name', d.givenBy ? null : d.givenByName || null);
    }
    if (d.status !== undefined) {
      add('status', d.status);
      sets.push(`completed_at = ${['done', 'cancelled'].includes(d.status) ? 'now()' : 'NULL'}`);
      if (['done', 'cancelled'].includes(d.status)) sets.push('waiting_on = NULL');
    }
    if (sets.length) await c.query(`UPDATE tasks SET ${sets.join(', ')}, updated_at = now() WHERE id = $1`, p);

    const changed = (k, col) => d[k] !== undefined && String(d[k] ?? '') !== String(t[col] ?? '');
    const sChanged = changed('status', 'status'); const pChanged = changed('progress', 'progress'); const wChanged = changed('waitingOn', 'waiting_on');
    if (d.note || sChanged || pChanged || wChanged) {
      await c.query(`INSERT INTO task_updates (task_id, user_id, note, status, progress, waiting_on) VALUES ($1,$2,$3,$4,$5,$6)`,
        [id, user.id, d.note || null, sChanged ? d.status : null, pChanged ? d.progress : null, wChanged ? d.waitingOn || '' : null]);
      if (!sets.length) await c.query('UPDATE tasks SET updated_at = now() WHERE id = $1', [id]);
    }
    const after = await load(user, id, c);
    await audit(c, { ...ctx, action: 'update', entity: 'task', entityId: id,
      before: { status: t.status, progress: t.progress, due_at: t.due_at, assigned_to: t.assigned_to },
      after: { status: after.status, progress: after.progress, due_at: after.due_at, assigned_to: after.assigned_to } });
    if (sChanged && d.status === 'done') {
      await tellGiver(after, user, 'done');
      const n = await repeat.next(c, after);
      if (n) after.next_due_at = n.due_at;
    }
    if (d.assignedTo && d.assignedTo !== t.assigned_to && d.assignedTo !== user.id) {
      const { rows: [a] } = await c.query('SELECT role FROM users WHERE id = $1', [d.assignedTo]);
      await notify.notify(c, { userId: d.assignedTo, type: 'task', title: `${user.full_name} passed you a task: ${after.title}`, link: linkFor(a.role) });
    }
    return after;
  });
}

// Steps: add, tick, rename, remove. Ticking moves the task's progress (and the last tick finishes it).
async function changeSteps(user, id, fn, note, ctx) {
  await db.tx(async (c) => { await load(user, id, c); await fn(c); });
  const p = await steps.progress(db, id);
  const t = await load(user, id);
  const patch = {};
  if (p !== null && p !== t.progress) patch.progress = p;
  if (p !== null && p < 100 && t.status === 'done') patch.status = 'in_progress';
  if (note) patch.note = note;
  return Object.keys(patch).length ? update(user, id, patch, ctx) : t;
}
const addSteps = (user, id, titles, ctx) => changeSteps(user, id, (c) => steps.add(c, id, titles), null, ctx);
async function tickStep(user, id, stepId, done, ctx) {
  let title = '';
  return changeSteps(user, id, async (c) => { title = (await steps.setDone(c, id, stepId, done, user.id)).title; },
    null, ctx).then(async (t) => {
    await db.query('INSERT INTO task_updates (task_id, user_id, note) VALUES ($1,$2,$3)', [id, user.id, `${done ? '✓' : 'Unticked:'} ${title}`]);
    return t;
  });
}
const renameStep = (user, id, stepId, title, ctx) => changeSteps(user, id, (c) => steps.rename(c, id, stepId, title), null, ctx);
const removeStep = (user, id, stepId, ctx) => changeSteps(user, id, (c) => steps.remove(c, id, stepId), null, ctx);

module.exports = { list, detail, create, update, addSteps, tickStep, renameStep, removeStep };
