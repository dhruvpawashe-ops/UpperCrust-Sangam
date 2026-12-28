'use strict';
// Ticketing: anyone can raise a ticket to operations (auto-assigned) or to a named colleague.
// Every ticket has one owner, an SLA and a full history; the assignee sees it in their queue.
// The raiser can edit, withdraw or close it at any time; people can be tagged in, and files attached.
const db = require('../../db/pool');
const { can } = require('../../middleware/rbac');
const { assertInvestorAccess } = require('../investors/access');
const { notify } = require('../notifications/service');
const { audit } = require('../../lib/audit');
const { notFound, forbidden, badRequest } = require('../../lib/errors');

const { ACTIVE, PAUSED } = require('./statuses');
const routing = require('./routing');

const OPS = ['ops_manager', 'ops_executive'];

// Allowed status moves and who may make them.
// 'owner' (the raiser, the client's RM, managers) can withdraw it or close it as sorted at any point;
// 'requester' confirms and closes, or reopens, once it is resolved.
const WAIT = { pending_client: 'worker', pending_rm: 'worker', pending_amc: 'worker' };
const FLOW = {
  open:           { in_progress: 'worker', ...WAIT, resolved: 'worker', cancelled: 'owner', closed: 'owner' },
  in_progress:    { ...WAIT, resolved: 'worker', cancelled: 'owner', closed: 'owner' },
  pending_client: { in_progress: 'worker', pending_rm: 'worker', pending_amc: 'worker', resolved: 'worker', cancelled: 'owner', closed: 'owner' },
  pending_rm:     { in_progress: 'worker', pending_client: 'worker', pending_amc: 'worker', resolved: 'worker', cancelled: 'owner', closed: 'owner' },
  pending_amc:    { in_progress: 'worker', pending_client: 'worker', pending_rm: 'worker', resolved: 'worker', cancelled: 'owner', closed: 'owner' },
  resolved:       { closed: 'requester', in_progress: 'requester' },
};
const MANAGERS = ['ops_manager', 'admin'];

// Who sees a ticket: leadership and the ops manager see every ticket. Everyone else, ops executives included,
// sees only tickets they are part of: raised it, it is about their client, it is with them, or they were tagged in.
function visibility(user, params) {
  if (can(user, 'tickets.view_all') || user.role === 'admin') return 'TRUE';
  if (user.role === 'branch_manager') {
    params.push(user.branch_id);
    params.push(user.id);
    return `(ru.branch_id = $${params.length - 1} OR rb.branch_id = $${params.length - 1} OR t.assigned_to = $${params.length}
      OR EXISTS (SELECT 1 FROM ticket_watchers w WHERE w.ticket_id = t.id AND w.user_id = $${params.length}))`;
  }
  params.push(user.id);
  return `(t.rm_user_id = $${params.length} OR t.raised_by = $${params.length} OR t.assigned_to = $${params.length}
    OR EXISTS (SELECT 1 FROM ticket_watchers w WHERE w.ticket_id = t.id AND w.user_id = $${params.length}))`;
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
      const { rows: [a] } = await c.query('SELECT id, role FROM users WHERE id = $1 AND is_active', [d.assigneeId]);
      if (!a) throw badRequest('That person is not an active user');
      if (a.id === user.id) throw badRequest('Pick someone other than yourself');
      if (cat.audience !== 'anyone' && !OPS.includes(a.role)) throw badRequest('Operations requests go to someone in the operations team');
      assignee = a.id;
    } else if (cat.audience === 'anyone') {
      throw badRequest('Choose who this ticket is for');
    } else {
      assignee = await routing.pickAssignee(c, cat.id);
    }
    const { rows: [t] } = await c.query(
      `INSERT INTO tickets (number, category_id, subject, description, priority, investor_id, rm_user_id, raised_by,
                            assigned_to, amount, amc, folio, scheme, due_at)
       VALUES ('TKT-' || nextval('ticket_number_seq'), $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12, now() + make_interval(hours => $13::int))
       RETURNING *`,
      [cat.id, d.subject, d.description || null, priority, d.investorId || null, rmUserId, user.id, assignee,
       d.amount ?? null, d.amc || null, d.folio || null, d.scheme || null, slaHours]);
    await logEvent(c, t.id, user.id, 'created', null, 'open', { slaHours });
    if (d.watcherIds?.length) await addWatchers(c, t.id, d.watcherIds.filter((x) => x !== user.id && x !== assignee));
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
  if (f.waitingOnMe) { params.push(user.id); w.push(`t.status = 'pending_rm' AND (t.rm_user_id = $${params.length} OR t.raised_by = $${params.length})`); }
  const act = params.push(ACTIVE); const paused = params.push(PAUSED);
  const { rows } = await db.query(
    `SELECT t.id, t.number, t.subject, t.status, t.priority, t.due_at, t.sla_breached, t.escalation_level,
            t.created_at, t.resolved_at, c.name AS category, i.id AS investor_id, i.name AS investor,
            au.full_name AS assignee, ru.full_name AS rm_name, rb.full_name AS raised_by_name,
            (t.status = ANY($${act}) AND t.status <> ALL($${paused}) AND t.due_at < now()) AS overdue
       ${BASE} WHERE ${w.join(' AND ')}
      ORDER BY (t.status = ANY($${act})) DESC, t.sla_breached DESC,
               CASE t.priority WHEN 'critical' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END, t.due_at
      LIMIT 500`, params);
  return rows;
}

async function detail(user, id) {
  const t = await getVisible(user, id);
  const internalOk = OPS.includes(user.role) || user.role === 'admin';
  const [comments, events, watchers, files] = await Promise.all([
    db.query(`SELECT cm.id, cm.body, cm.is_internal, cm.created_at, cm.author_id, u.full_name AS author, u.role,
                     a.id AS file_id, a.file_name, a.mime AS file_mime, a.size_bytes AS file_size
                FROM ticket_comments cm JOIN users u ON u.id = cm.author_id
                LEFT JOIN ticket_attachments a ON a.id = cm.attachment_id AND a.deleted_at IS NULL
               WHERE cm.ticket_id = $1 AND ($2 OR NOT cm.is_internal) ORDER BY cm.created_at`, [id, internalOk]),
    db.query(`SELECT e.event, e.from_status, e.to_status, e.meta, e.created_at, u.full_name AS actor
                FROM ticket_events e LEFT JOIN users u ON u.id = e.actor_id WHERE e.ticket_id = $1 ORDER BY e.id`, [id]),
    db.query(`SELECT u.id, u.full_name FROM ticket_watchers w JOIN users u ON u.id = w.user_id WHERE w.ticket_id = $1 ORDER BY u.full_name`, [id]),
    db.query(`SELECT a.id, a.file_name, a.mime, a.size_bytes, a.created_at, a.uploaded_by, u.full_name AS uploader
                FROM ticket_attachments a JOIN users u ON u.id = a.uploaded_by WHERE a.ticket_id = $1 AND a.deleted_at IS NULL
               ORDER BY a.created_at`, [id]),
  ]);
  const r = roleFor(user, t);
  return { ticket: t, comments: comments.rows, events: events.rows, watchers: watchers.rows, attachments: files.rows,
    can: { edit: ACTIVE.includes(t.status) && canEdit(user, t), work: r.has('worker'),
      own: r.has('owner') && ACTIVE.includes(t.status), confirm: r.has('requester') && t.status === 'resolved' } };
}

function roleFor(user, t) {
  const roles = new Set();
  if (t.assigned_to === user.id || MANAGERS.includes(user.role)) roles.add('worker');
  if (t.raised_by === user.id || t.rm_user_id === user.id || MANAGERS.includes(user.role)) {
    roles.add('requester'); roles.add('owner');
  }
  return roles;
}
const canEdit = (user, t) => t.raised_by === user.id || t.assigned_to === user.id || MANAGERS.includes(user.role);

// Everyone who should hear about a change: raiser, client's RM, assignee and watchers — never the person acting.
async function audience(c, t, actorId, extra = []) {
  const { rows } = await c.query('SELECT user_id FROM ticket_watchers WHERE ticket_id = $1', [t.id]);
  return [...new Set([t.raised_by, t.rm_user_id, t.assigned_to, ...rows.map((r) => r.user_id), ...extra])]
    .filter((x) => x && x !== actorId);
}
async function tell(c, ids, t, title, body) {
  for (const uid of ids) await notify(c, { userId: uid, type: 'ticket', link: `/requests/${t.id}`, title, body: body ? String(body).slice(0, 160) : null });
}

// Waiting on the RM: the client's RM and whoever raised it are asked directly; everyone else just hears the status.
const rmSide = (t) => [...new Set([t.rm_user_id, t.raised_by].filter(Boolean))];
async function tellRm(c, t, user, note) {
  const ask = rmSide(t).filter((x) => x !== user.id);
  await tell(c, ask, t, `${t.number} is waiting on you: ${t.subject}`, note || 'Operations need documents or an answer from you. Reply on the ticket.');
  const rest = (await audience(c, t, user.id)).filter((x) => !ask.includes(x));
  await tell(c, rest, t, `${t.number} waiting on the RM: ${t.subject}`, note);
}

// An RM answering a ticket that waits on them hands it straight back to operations.
async function resumeIfRmReplied(c, t, user) {
  if (t.status !== 'pending_rm' || !rmSide(t).includes(user.id)) return false;
  await c.query(
    `UPDATE tickets SET status = 'in_progress', updated_at = now(),
            sla_paused_minutes = sla_paused_minutes + CASE WHEN sla_paused_at IS NULL THEN 0 ELSE ceil(extract(epoch FROM now() - sla_paused_at) / 60)::int END,
            due_at = due_at + coalesce(now() - sla_paused_at, interval '0'), sla_paused_at = NULL
      WHERE id = $1`, [t.id]);
  await logEvent(c, t.id, user.id, 'status', 'pending_rm', 'in_progress', { note: 'RM replied' });
  return true;
}

async function transition(user, id, { status, note: givenNote, rating }, ctx) {
  let note = givenNote;
  return db.tx(async (c) => {
    await c.query('SELECT 1 FROM tickets WHERE id = $1 FOR UPDATE', [id]);
    const t = await getVisible(user, id, c);
    const need = FLOW[t.status]?.[status];
    if (!need) throw badRequest(`Cannot move a ${t.status} ticket to ${status}`);
    if (!roleFor(user, t).has(need)) throw forbidden('You are not allowed to make this change');
    if (status === 'resolved' && !note) throw badRequest('Add a note explaining the resolution');
    if (status === 'pending_rm' && !note) throw badRequest('Say what you need from the RM');
    if (status === 'cancelled' && !note) note = 'Withdrawn';
    const early = status === 'closed' && t.status !== 'resolved'; // closed by the raiser before anyone resolved it
    const reopen = t.status === 'resolved' && status === 'in_progress';
    if (reopen && !note) throw badRequest('Say why the ticket is being reopened');

    const sets = ['status = $2', 'updated_at = now()'];
    // SLA clock pauses while waiting on the client or on the RM; it runs while waiting on an AMC.
    if (PAUSED.includes(status) && !t.sla_paused_at) sets.push('sla_paused_at = now()');
    if (PAUSED.includes(t.status) && !PAUSED.includes(status) && t.sla_paused_at) {
      sets.push(`sla_paused_minutes = sla_paused_minutes + ceil(extract(epoch FROM now() - sla_paused_at) / 60)::int`,
        'due_at = due_at + (now() - sla_paused_at)', 'sla_paused_at = NULL');
    }
    if (need === 'worker' && !t.first_response_at) sets.push('first_response_at = now()');
    if (status === 'resolved') sets.push('resolved_at = now()', 'resolution_note = $3', 'sla_breached = sla_breached OR now() > due_at');
    if (status === 'closed') sets.push('closed_at = now()');
    if (early) sets.push('resolved_at = now()', 'sla_paused_at = NULL');
    if (early && note) sets.push('resolution_note = $3');
    if (status === 'closed' && rating) sets.push(`rating = ${Number(rating)}`, `rating_note = ${note && !early ? '$3' : 'NULL'}`);
    if (status === 'cancelled') sets.push('closed_at = now()', 'resolution_note = $3', 'sla_paused_at = NULL');
    if (reopen) sets.push('reopen_count = reopen_count + 1', 'resolved_at = NULL');
    const usesNote = ['resolved', 'cancelled'].includes(status) || (status === 'closed' && !!note && (early || !!rating));
    const { rows: [after] } = await c.query(
      `UPDATE tickets SET ${sets.join(', ')} WHERE id = $1 RETURNING *`, usesNote ? [id, status, note] : [id, status]);

    await logEvent(c, id, user.id, reopen ? 'reopened' : 'status', t.status, status, note ? { note } : {});
    if (note && !usesNote) {
      await c.query('INSERT INTO ticket_comments (ticket_id, author_id, body, is_internal) VALUES ($1,$2,$3,false)', [id, user.id, note]);
    }
    const WORD = { in_progress: reopen ? 'reopened' : 'being worked on', pending_client: 'waiting on the client', pending_rm: 'waiting on you',
      pending_amc: 'waiting on someone else', resolved: 'resolved', closed: 'closed', cancelled: 'withdrawn' };
    if (status === 'pending_rm') await tellRm(c, t, user, note);
    else await tell(c, await audience(c, t, user.id), t, `${t.number} ${WORD[status]}: ${t.subject}`, note);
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
    // Whoever had it stays on the ticket as a watcher, so handing it over doesn't make it disappear for them.
    if (t.assigned_to && t.assigned_to !== assigneeId) await addWatchers(c, id, [t.assigned_to]);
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
            count(*) FILTER (WHERE raised_by = $1)::int AS raised_open,
            count(*) FILTER (WHERE status = 'pending_rm' AND (rm_user_id = $1 OR raised_by = $1))::int AS waiting_on_me
       FROM tickets WHERE status = ANY($2)`, [user.id, ACTIVE]);
  return r;
}

// A chat message: text, a file, or both. Everyone on the ticket hears about it once.
async function comment(user, id, { body = '', isInternal, mentionIds = [], file }, ctx) {
  return db.tx(async (c) => {
    const t = await getVisible(user, id, c);
    const internal = !!isInternal;
    if (internal && !(OPS.includes(user.role) || user.role === 'admin')) throw forbidden('Only operations can add internal notes');
    if (!body.trim() && !file) throw badRequest('Write a message or attach a file');
    const a = file ? await insertFile(c, user, t, file) : null;
    const { rows: [cm] } = await c.query(
      'INSERT INTO ticket_comments (ticket_id, author_id, body, is_internal, attachment_id) VALUES ($1,$2,$3,$4,$5) RETURNING *',
      [id, user.id, body.trim(), internal, a?.id || null]);
    body = body.trim() || `📎 ${a.file_name}`;
    const resumed = !internal && await resumeIfRmReplied(c, t, user);
    if (t.assigned_to === user.id && !t.first_response_at && !internal) {
      await c.query('UPDATE tickets SET first_response_at = now() WHERE id = $1', [id]);
    }
    await c.query('UPDATE tickets SET updated_at = now() WHERE id = $1', [id]);
    // Tagged people join the ticket as watchers so they keep hearing about it.
    const tagged = [...new Set(mentionIds)].filter((x) => x !== user.id);
    if (tagged.length && !internal) await addWatchers(c, id, tagged);
    const recipients = internal ? [t.assigned_to].filter((x) => x && x !== user.id) : await audience(c, t, user.id, tagged);
    await tell(c, recipients.filter((x) => !tagged.includes(x)), t,
      resumed ? `${user.full_name || 'The RM'} replied on ${t.number}: it’s back with operations` : `New comment on ${t.number}`, body);
    await tell(c, tagged, t, `${user.full_name || 'A colleague'} tagged you on ${t.number}`, body);
    await audit(c, { ...ctx, action: 'comment', entity: 'ticket', entityId: id });
    return cm;
  });
}

// Edit while the ticket is active: raiser, assignee, ops managers and admins.
async function update(user, id, d, ctx) {
  return db.tx(async (c) => {
    await c.query('SELECT 1 FROM tickets WHERE id = $1 FOR UPDATE', [id]);
    const t = await getVisible(user, id, c);
    if (!ACTIVE.includes(t.status)) throw badRequest('Only an active ticket can be edited');
    if (!canEdit(user, t)) throw forbidden('Only the person who raised it, the person working on it or a manager can edit');
    const map = { subject: 'subject', description: 'description', priority: 'priority', amount: 'amount', amc: 'amc',
      folio: 'folio', scheme: 'scheme', dueAt: 'due_at', categoryId: 'category_id' };
    const sets = []; const vals = [id]; const changed = {};
    for (const [k, col] of Object.entries(map)) {
      if (d[k] === undefined) continue;
      vals.push(d[k] === '' ? null : d[k]); sets.push(`${col} = $${vals.length}`); changed[k] = d[k];
    }
    if (d.investorId !== undefined) {
      let rm = null;
      if (d.investorId) rm = (await assertInvestorAccess(user, d.investorId, c)).owner_user_id;
      vals.push(d.investorId || null); sets.push(`investor_id = $${vals.length}`);
      vals.push(rm); sets.push(`rm_user_id = $${vals.length}`); changed.investorId = d.investorId;
    }
    if (d.categoryId) {
      const { rows: [cat] } = await c.query('SELECT id FROM ticket_categories WHERE id = $1 AND is_active', [d.categoryId]);
      if (!cat) throw badRequest('Unknown ticket category');
    }
    if (d.dueAt && d.dueAt !== String(t.due_at)) sets.push('sla_breached = false', 'escalation_level = 0');
    if (!sets.length) return t;
    sets.push('edited_at = now()', 'updated_at = now()');
    const { rows: [after] } = await c.query(`UPDATE tickets SET ${sets.join(', ')} WHERE id = $1 RETURNING *`, vals);
    await logEvent(c, id, user.id, 'edited', null, null, { fields: Object.keys(changed) });
    await tell(c, await audience(c, t, user.id), t, `${t.number} was edited`, `Changed: ${Object.keys(changed).join(', ')}`);
    await audit(c, { ...ctx, action: 'update', entity: 'ticket', entityId: id, after: changed });
    return after;
  });
}

async function addWatchers(c, id, userIds) {
  if (!userIds.length) return;
  await c.query(
    `INSERT INTO ticket_watchers (ticket_id, user_id) SELECT $1, u.id FROM users u WHERE u.id = ANY($2) AND u.is_active
     ON CONFLICT DO NOTHING`, [id, userIds]);
}
async function watch(user, id, userIds, ctx) {
  return db.tx(async (c) => {
    const t = await getVisible(user, id, c);
    await addWatchers(c, id, userIds);
    await tell(c, userIds.filter((x) => x !== user.id), t, `${user.full_name || 'A colleague'} added you to ${t.number}`, t.subject);
    await logEvent(c, id, user.id, 'watchers_added', null, null, { users: userIds });
    await audit(c, { ...ctx, action: 'watch', entity: 'ticket', entityId: id, after: { userIds } });
  });
}
async function unwatch(user, id, userId, ctx) {
  const t = await getVisible(user, id);
  if (userId !== user.id && !canEdit(user, t)) throw forbidden('You can only remove yourself');
  await db.query('DELETE FROM ticket_watchers WHERE ticket_id = $1 AND user_id = $2', [id, userId]);
  await audit(db, { ...ctx, action: 'unwatch', entity: 'ticket', entityId: id, after: { userId } });
}

const MAX_FILES = 30;
async function insertFile(c, user, t, file) {
  const { rows: [k] } = await c.query('SELECT count(*)::int AS n FROM ticket_attachments WHERE ticket_id = $1 AND deleted_at IS NULL', [t.id]);
  if (k.n >= MAX_FILES) throw badRequest(`A ticket can hold ${MAX_FILES} files`);
  const { rows: [a] } = await c.query(
    `INSERT INTO ticket_attachments (ticket_id, file_name, mime, size_bytes, data, uploaded_by)
     VALUES ($1,$2,$3,$4,$5,$6) RETURNING id, file_name, mime, size_bytes, created_at`,
    [t.id, file.name.slice(0, 200), file.mime, file.size, file.data, user.id]);
  await c.query('UPDATE tickets SET updated_at = now() WHERE id = $1', [t.id]);
  await logEvent(c, t.id, user.id, 'file_added', null, null, { name: a.file_name });
  return a;
}
async function attach(user, id, file, ctx, { quiet = false } = {}) {
  return db.tx(async (c) => {
    const t = await getVisible(user, id, c);
    const a = await insertFile(c, user, t, file);
    if (!quiet) await tell(c, await audience(c, t, user.id), t, `File added to ${t.number}`, a.file_name);
    await audit(c, { ...ctx, action: 'attach', entity: 'ticket', entityId: id, after: { file: a.file_name, size: a.size_bytes } });
    return a;
  });
}
async function download(user, id, fileId) {
  await getVisible(user, id);
  const { rows: [a] } = await db.query(
    'SELECT file_name, mime, data FROM ticket_attachments WHERE id = $1 AND ticket_id = $2 AND deleted_at IS NULL', [fileId, id]);
  if (!a) throw notFound('File not found');
  return a;
}
async function removeFile(user, id, fileId, ctx) {
  const t = await getVisible(user, id);
  const { rows: [a] } = await db.query('SELECT uploaded_by, file_name FROM ticket_attachments WHERE id = $1 AND ticket_id = $2 AND deleted_at IS NULL', [fileId, id]);
  if (!a) throw notFound('File not found');
  if (a.uploaded_by !== user.id && !MANAGERS.includes(user.role)) throw forbidden('Only the person who added a file can remove it');
  await db.query('UPDATE ticket_attachments SET deleted_at = now() WHERE id = $1', [fileId]);
  await logEvent(db, id, user.id, 'file_removed', null, null, { name: a.file_name });
  await audit(db, { ...ctx, action: 'detach', entity: 'ticket', entityId: t.id, after: { file: a.file_name } });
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

module.exports = { handlers: routing.handlers, setHandlers: routing.setHandlers, visibility, create, list, detail, transition, assign, summary, comment, categories, updateCategory, update, watch, unwatch,
  attach, download, removeFile, ACTIVE };
