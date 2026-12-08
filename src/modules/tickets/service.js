'use strict';
// Ticketing: anyone can raise a ticket to operations (auto-assigned) or to a named colleague.
// Every ticket has one owner, an SLA and a full history; the assignee sees it in their queue.
const db = require('../../db/pool');
const { can } = require('../../middleware/rbac');
const { assertInvestorAccess } = require('../investors/access');
const { notify } = require('../notifications/service');
const { audit } = require('../../lib/audit');
const { notFound, forbidden, badRequest } = require('../../lib/errors');

const OPS = ['ops_manager', 'ops_executive'];
const ACTIVE = ['open', 'in_progress', 'pending_client', 'pending_amc'];

// Allowed status moves and who may make them.
const FLOW = {
  open:           { in_progress: 'worker', pending_client: 'worker', pending_amc: 'worker', resolved: 'worker', cancelled: 'owner' },
  in_progress:    { pending_client: 'worker', pending_amc: 'worker', resolved: 'worker', cancelled: 'owner' },
  pending_client: { in_progress: 'worker', resolved: 'worker', cancelled: 'owner' },
  pending_amc:    { in_progress: 'worker', resolved: 'worker' },
  resolved:       { closed: 'requester', in_progress: 'requester' },
};

function visibility(user, params) {
  if (can(user, 'tickets.view_all') || OPS.includes(user.role) || user.role === 'admin') return 'TRUE';
  if (user.role === 'branch_manager') {
    params.push(user.branch_id);
    params.push(user.id);
    return `(ru.branch_id = $${params.length - 1} OR rb.branch_id = $${params.length - 1} OR t.assigned_to = $${params.length})`;
  }
  params.push(user.id);
  return `(t.rm_user_id = $${params.length} OR t.raised_by = $${params.length} OR t.assigned_to = $${params.length})`;
}

const BASE = `FROM tickets t JOIN ticket_categories c ON c.id = t.category_id
  LEFT JOIN investors i ON i.id = t.investor_id LEFT JOIN users au ON au.id = t.assigned_to
  LEFT JOIN users ru ON ru.id = t.rm_user_id LEFT JOIN users rb ON rb.id = t.raised_by`;

async function getVisible(user, id, c = db) {
  const params = [id];
  const { rows: [t] } = await c.query(
    `SELECT t.*, c.name AS category, c.code AS category_code, c.checklist, i.name AS investor,
            au.full_name AS assignee, ru.full_name AS rm_name, rb.full_name AS raised_by_name
       ${BASE} WHERE t.id = $1 AND ${visibility(user, params)}`, params);
  if (!t) throw notFound('Ticket not found');
  return t;
}

async function pickAssignee(c) {
  // Least-loaded active ops executive; fall back to ops managers.
  const { rows } = await c.query(
    `SELECT u.id FROM users u LEFT JOIN tickets t ON t.assigned_to = u.id AND t.status = ANY($1)
      WHERE u.is_active AND u.role = ANY($2)
      GROUP BY u.id, u.role ORDER BY (u.role = 'ops_executive') DESC, count(t.id), random() LIMIT 1`,
    [ACTIVE, OPS]);
  return rows[0]?.id || null;
}

async function logEvent(c, ticketId, actorId, event, from, to, meta = {}) {
  await c.query(
    `INSERT INTO ticket_events (ticket_id, actor_id, event, from_status, to_status, meta) VALUES ($1,$2,$3,$4,$5,$6)`,
    [ticketId, actorId, event, from, to, JSON.stringify(meta)]);
}

async function create(user, d, ctx) {
  return db.tx(async (c) => {
    const { rows: [cat] } = await c.query('SELECT * FROM ticket_categories WHERE id = $1 AND is_active', [d.categoryId]);
    if (!cat) throw badRequest('Unknown ticket category');
    let rmUserId = null;
    if (d.investorId) {
      const inv = await assertInvestorAccess(user, d.investorId, c);
      rmUserId = inv.owner_user_id;
    }
    const priority = d.priority || cat.default_priority;
    const slaHours = priority === 'critical' ? Math.max(4, Math.ceil(cat.sla_hours / 2)) : cat.sla_hours;
    let assignee = null;
    if (d.assigneeId) {
      const { rows: [a] } = await c.query('SELECT id FROM users WHERE id = $1 AND is_active', [d.assigneeId]);
      if (!a) throw badRequest('That person is not an active user');
      if (a.id === user.id) throw badRequest('Pick someone other than yourself');
      assignee = a.id;
    } else if (cat.audience === 'anyone') {
      throw badRequest('Choose who this ticket is for');
    } else {
      assignee = await pickAssignee(c);
    }
    const { rows: [t] } = await c.query(
      `INSERT INTO tickets (number, category_id, subject, description, priority, investor_id, rm_user_id, raised_by,
                            assigned_to, amount, amc, folio, scheme, due_at)
       VALUES ('TKT-' || nextval('ticket_number_seq'), $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12, now() + make_interval(hours => $13::int))
       RETURNING *`,
      [cat.id, d.subject, d.description || null, priority, d.investorId || null, rmUserId, user.id, assignee,
       d.amount ?? null, d.amc || null, d.folio || null, d.scheme || null, slaHours]);
    await logEvent(c, t.id, user.id, 'created', null, 'open', { slaHours });
    if (assignee) {
      await logEvent(c, t.id, d.assigneeId ? user.id : null, d.assigneeId ? 'assigned' : 'auto_assigned', null, null, { to: assignee });
      await notify(c, { userId: assignee, type: 'ticket', link: `/requests/${t.id}`,
        title: `${t.number} for you from ${user.full_name || 'a colleague'}: ${cat.name}`, body: `${t.subject} · due in ${slaHours}h` });
    }
    await audit(c, { ...ctx, action: 'create', entity: 'ticket', entityId: t.id, after: { number: t.number, category: cat.code } });
    return t;
  });
}

async function list(user, f) {
  const params = [];
  const w = [visibility(user, params)];
  if (f.view === 'active') { params.push(ACTIVE); w.push(`t.status = ANY($${params.length})`); }
  if (f.view === 'closed') w.push(`t.status IN ('resolved','closed','cancelled')`);
  if (f.mine) { params.push(user.id); w.push(`t.assigned_to = $${params.length}`); }
  if (f.raisedByMe) { params.push(user.id); w.push(`t.raised_by = $${params.length}`); }
  if (f.assigneeId) { params.push(f.assigneeId); w.push(`t.assigned_to = $${params.length}`); }
  if (f.categoryId) { params.push(f.categoryId); w.push(`t.category_id = $${params.length}`); }
  if (f.status) { params.push(f.status); w.push(`t.status = $${params.length}`); }
  if (f.breached) w.push('t.sla_breached');
  if (f.q) { params.push(`%${f.q.toLowerCase()}%`); w.push(`(lower(t.number) LIKE $${params.length} OR lower(t.subject) LIKE $${params.length} OR lower(i.name) LIKE $${params.length})`); }
  const { rows } = await db.query(
    `SELECT t.id, t.number, t.subject, t.status, t.priority, t.due_at, t.sla_breached, t.escalation_level,
            t.created_at, t.resolved_at, c.name AS category, i.id AS investor_id, i.name AS investor,
            au.full_name AS assignee, ru.full_name AS rm_name, rb.full_name AS raised_by_name,
            (t.status = ANY($${params.push(ACTIVE)}) AND t.status <> 'pending_client' AND t.due_at < now()) AS overdue
       ${BASE} WHERE ${w.join(' AND ')}
      ORDER BY (t.status = ANY($${params.length})) DESC, t.sla_breached DESC,
               CASE t.priority WHEN 'critical' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END, t.due_at
      LIMIT 500`, params);
  return rows;
}

async function detail(user, id) {
  const t = await getVisible(user, id);
  const internalOk = OPS.includes(user.role) || user.role === 'admin';
  const [comments, events] = await Promise.all([
    db.query(`SELECT cm.id, cm.body, cm.is_internal, cm.created_at, u.full_name AS author, u.role
                FROM ticket_comments cm JOIN users u ON u.id = cm.author_id
               WHERE cm.ticket_id = $1 AND ($2 OR NOT cm.is_internal) ORDER BY cm.created_at`, [id, internalOk]),
    db.query(`SELECT e.event, e.from_status, e.to_status, e.meta, e.created_at, u.full_name AS actor
                FROM ticket_events e LEFT JOIN users u ON u.id = e.actor_id WHERE e.ticket_id = $1 ORDER BY e.id`, [id]),
  ]);
  return { ticket: t, comments: comments.rows, events: events.rows };
}

function roleFor(user, t) {
  const roles = new Set();
  if (t.assigned_to === user.id || ['ops_manager', 'admin'].includes(user.role)) roles.add('worker');
  if (t.raised_by === user.id || t.rm_user_id === user.id || ['ops_manager', 'admin'].includes(user.role)) {
    roles.add('requester'); roles.add('owner');
  }
  return roles;
}

async function transition(user, id, { status, note }, ctx) {
  return db.tx(async (c) => {
    await c.query('SELECT 1 FROM tickets WHERE id = $1 FOR UPDATE', [id]);
    const t = await getVisible(user, id, c);
    const need = FLOW[t.status]?.[status];
    if (!need) throw badRequest(`Cannot move a ${t.status} ticket to ${status}`);
    if (!roleFor(user, t).has(need)) throw forbidden('You are not allowed to make this change');
    if (['resolved', 'cancelled'].includes(status) && !note) throw badRequest('Add a note explaining the resolution');
    const reopen = t.status === 'resolved' && status === 'in_progress';
    if (reopen && !note) throw badRequest('Say why the ticket is being reopened');

    const sets = ['status = $2', 'updated_at = now()'];
    // SLA clock pauses only while waiting on the client.
    if (status === 'pending_client' && !t.sla_paused_at) sets.push('sla_paused_at = now()');
    if (t.status === 'pending_client' && status !== 'pending_client' && t.sla_paused_at) {
      sets.push(`sla_paused_minutes = sla_paused_minutes + ceil(extract(epoch FROM now() - sla_paused_at) / 60)::int`,
        'due_at = due_at + (now() - sla_paused_at)', 'sla_paused_at = NULL');
    }
    if (need === 'worker' && !t.first_response_at) sets.push('first_response_at = now()');
    if (status === 'resolved') sets.push('resolved_at = now()', 'resolution_note = $3', 'sla_breached = sla_breached OR now() > due_at');
    if (status === 'closed') sets.push('closed_at = now()');
    if (status === 'cancelled') sets.push('closed_at = now()', 'resolution_note = $3');
    if (reopen) sets.push('reopen_count = reopen_count + 1', 'resolved_at = NULL');
    const usesNote = ['resolved', 'cancelled'].includes(status);
    const { rows: [after] } = await c.query(
      `UPDATE tickets SET ${sets.join(', ')} WHERE id = $1 RETURNING *`, usesNote ? [id, status, note] : [id, status]);

    await logEvent(c, id, user.id, reopen ? 'reopened' : 'status', t.status, status, note ? { note } : {});
    if (note && !usesNote) {
      await c.query('INSERT INTO ticket_comments (ticket_id, author_id, body, is_internal) VALUES ($1,$2,$3,false)', [id, user.id, note]);
    }
    const tell = status === 'resolved' ? [t.raised_by, t.rm_user_id] : reopen ? [t.assigned_to] : [];
    for (const uid of new Set(tell.filter((x) => x && x !== user.id))) {
      await notify(c, { userId: uid, type: 'ticket', link: `/requests/${id}`,
        title: `${t.number} ${reopen ? 'reopened' : 'resolved'}: ${t.subject}`, body: note || null });
    }
    await audit(c, { ...ctx, action: 'transition', entity: 'ticket', entityId: id, before: { status: t.status }, after: { status } });
    return after;
  });
}

// Reassign: the current owner can hand a ticket on; ops managers and admins can move any ticket.
async function assign(user, id, assigneeId, ctx) {
  return db.tx(async (c) => {
    const t = await getVisible(user, id, c);
    if (!ACTIVE.includes(t.status)) throw badRequest('Only active tickets can be reassigned');
    if (t.assigned_to !== user.id && !can(user, 'tickets.assign')) throw forbidden('Only the current owner or an ops manager can reassign');
    const { rows: [a] } = await c.query('SELECT id FROM users WHERE id = $1 AND is_active', [assigneeId]);
    if (!a) throw badRequest('That person is not an active user');
    await c.query('UPDATE tickets SET assigned_to = $2, updated_at = now() WHERE id = $1', [id, assigneeId]);
    await logEvent(c, id, user.id, 'assigned', null, null, { from: t.assigned_to, to: assigneeId });
    await notify(c, { userId: assigneeId, type: 'ticket', link: `/requests/${id}`, title: `${t.number} passed to you`, body: t.subject });
    await audit(c, { ...ctx, action: 'assign', entity: 'ticket', entityId: id, before: { assigned_to: t.assigned_to }, after: { assigned_to: assigneeId } });
  });
}

// Counts for the sidebar badge and home page.
async function summary(user) {
  const { rows: [r] } = await db.query(
    `SELECT count(*) FILTER (WHERE assigned_to = $1)::int AS for_me,
            count(*) FILTER (WHERE assigned_to = $1 AND (sla_breached OR due_at < now()))::int AS for_me_late,
            count(*) FILTER (WHERE raised_by = $1)::int AS raised_open
       FROM tickets WHERE status = ANY($2)`, [user.id, ACTIVE]);
  return r;
}

async function comment(user, id, { body, isInternal }, ctx) {
  return db.tx(async (c) => {
    const t = await getVisible(user, id, c);
    const internal = !!isInternal;
    if (internal && !(OPS.includes(user.role) || user.role === 'admin')) throw forbidden('Only operations can add internal notes');
    const { rows: [cm] } = await c.query(
      'INSERT INTO ticket_comments (ticket_id, author_id, body, is_internal) VALUES ($1,$2,$3,$4) RETURNING *',
      [id, user.id, body, internal]);
    if (t.assigned_to === user.id && !t.first_response_at && !internal) {
      await c.query('UPDATE tickets SET first_response_at = now() WHERE id = $1', [id]);
    }
    await c.query('UPDATE tickets SET updated_at = now() WHERE id = $1', [id]);
    const recipients = internal ? [t.assigned_to] : [t.assigned_to, t.raised_by, t.rm_user_id];
    for (const uid of new Set(recipients.filter((x) => x && x !== user.id))) {
      await notify(c, { userId: uid, type: 'ticket', link: `/requests/${id}`, title: `New comment on ${t.number}`, body: body.slice(0, 140) });
    }
    await audit(c, { ...ctx, action: 'comment', entity: 'ticket', entityId: id });
    return cm;
  });
}

async function categories(includeInactive) {
  return (await db.query('SELECT * FROM ticket_categories WHERE $1 OR is_active ORDER BY audience DESC, name', [!!includeInactive])).rows;
}

async function updateCategory(id, d, ctx) {
  const { rows: [before] } = await db.query('SELECT * FROM ticket_categories WHERE id = $1', [id]);
  if (!before) throw notFound('Category not found');
  const { rows: [after] } = await db.query(
    `UPDATE ticket_categories SET name = COALESCE($2, name), sla_hours = COALESCE($3, sla_hours),
            default_priority = COALESCE($4, default_priority), checklist = COALESCE($5, checklist),
            is_active = COALESCE($6, is_active) WHERE id = $1 RETURNING *`,
    [id, d.name, d.slaHours, d.defaultPriority, d.checklist, d.isActive]);
  await audit(db, { ...ctx, action: 'update', entity: 'ticket_category', entityId: id, before, after });
  return after;
}

module.exports = { create, list, detail, transition, assign, summary, comment, categories, updateCategory, ACTIVE };
