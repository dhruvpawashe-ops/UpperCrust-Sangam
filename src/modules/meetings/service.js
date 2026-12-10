'use strict';
// RM review meetings: save what was discussed, agree actions (they become tasks for the RM), and keep the
// numbers of the day so the next meeting can show what moved.
const db = require('../../db/pool');
const notify = require('../notifications/service');
const { audit } = require('../../lib/audit');
const { forbidden, notFound } = require('../../lib/errors');
const { pack, snapshotOf, assertTeam, history } = require('./pack');

async function create(user, d, ctx) {
  await assertTeam(user, d.rmId);
  const p = await pack(user, d.rmId, { from: d.periodFrom, to: d.periodTo });
  return db.tx(async (c) => {
    const { rows: [m] } = await c.query(
      `INSERT INTO rm_meetings (rm_id, held_by, held_on, period_from, period_to, rating, strengths, concerns, notes, next_meeting, snapshot)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,
      [d.rmId, user.id, d.heldOn, d.periodFrom, d.periodTo, d.rating ?? null, d.strengths || null, d.concerns || null,
       d.notes || null, d.nextMeeting || null, JSON.stringify(snapshotOf(p))]);
    for (const a of d.actions || []) {
      await c.query(
        `INSERT INTO tasks (title, description, priority, due_at, assigned_to, created_by, meeting_id)
         VALUES ($1,$2,$3,($4::date + time '18:00') AT TIME ZONE 'Asia/Kolkata',$5,$6,$7)`,
        [a.title, 'Agreed in your review meeting', a.priority || 'medium', a.dueOn, d.rmId, user.id, m.id]);
    }
    await notify.notify(c, { userId: d.rmId, type: 'rm_meeting', title: 'Notes from your review meeting',
      body: `${(d.actions || []).length} action${(d.actions || []).length === 1 ? '' : 's'} agreed`, link: `/meetings/${m.id}` });
    await audit(c, { ...ctx, action: 'create', entity: 'rm_meeting', entityId: m.id, after: { rmId: d.rmId, actions: (d.actions || []).length } });
    return m.id;
  });
}

async function load(id) {
  const { rows: [m] } = await db.query(
    `SELECT m.*, r.full_name AS rm_name, h.full_name AS held_by_name FROM rm_meetings m
       JOIN users r ON r.id = m.rm_id JOIN users h ON h.id = m.held_by WHERE m.id = $1 AND m.deleted_at IS NULL`, [id]);
  if (!m) throw notFound('Meeting not found');
  return m;
}

// Leaders in the RM's team see it; the RM sees their own meetings.
async function get(user, id) {
  const m = await load(id);
  if (m.rm_id !== user.id) await assertTeam(user, m.rm_id).catch(() => { throw forbidden(); });
  const { rows: actions } = await db.query(
    'SELECT id, title, status, priority, due_at, completed_at FROM tasks WHERE meeting_id = $1 ORDER BY due_at', [id]);
  return { ...m, actions };
}

async function update(user, id, d, ctx) {
  const m = await load(id);
  if (m.held_by !== user.id && user.role !== 'admin') throw forbidden('Only the person who held the meeting can edit it');
  await db.tx(async (c) => {
    await c.query(
      `UPDATE rm_meetings SET rating = $2, strengths = $3, concerns = $4, notes = $5, next_meeting = $6, updated_at = now() WHERE id = $1`,
      [id, d.rating ?? null, d.strengths || null, d.concerns || null, d.notes || null, d.nextMeeting || null]);
    for (const a of d.actions || []) {
      await c.query(
        `INSERT INTO tasks (title, description, priority, due_at, assigned_to, created_by, meeting_id)
         VALUES ($1,'Agreed in your review meeting',$2,($3::date + time '18:00') AT TIME ZONE 'Asia/Kolkata',$4,$5,$6)`,
        [a.title, a.priority || 'medium', a.dueOn, m.rm_id, user.id, id]);
    }
    await audit(c, { ...ctx, action: 'update', entity: 'rm_meeting', entityId: id, after: { added: (d.actions || []).length } });
  });
}

async function remove(user, id, ctx) {
  const m = await load(id);
  if (m.held_by !== user.id && user.role !== 'admin') throw forbidden();
  await db.query('UPDATE rm_meetings SET deleted_at = now() WHERE id = $1', [id]);
  await audit(db, { ...ctx, action: 'delete', entity: 'rm_meeting', entityId: id });
}

// All meetings a leader can see (or one RM's), with how many agreed actions are done.
async function list(user, rmId) {
  const params = [];
  let where = 'm.deleted_at IS NULL';
  if (['rm', 'senior_rm'].includes(user.role)) { params.push(user.id); where += ` AND m.rm_id = $${params.length}`; }
  else if (user.role === 'branch_manager') { params.push(user.branch_id); where += ` AND r.branch_id = $${params.length}`; }
  if (rmId) { params.push(rmId); where += ` AND m.rm_id = $${params.length}`; }
  const { rows } = await db.query(
    `SELECT m.id, m.rm_id, r.full_name AS rm_name, m.held_on, m.period_from, m.period_to, m.rating, m.next_meeting,
            h.full_name AS held_by_name,
            (SELECT count(*)::int FROM tasks t WHERE t.meeting_id = m.id) AS actions,
            (SELECT count(*)::int FROM tasks t WHERE t.meeting_id = m.id AND t.status = 'done') AS actions_done,
            (SELECT count(*)::int FROM tasks t WHERE t.meeting_id = m.id AND t.status IN ('open','in_progress') AND t.due_at < now()) AS actions_overdue
       FROM rm_meetings m JOIN users r ON r.id = m.rm_id JOIN users h ON h.id = m.held_by
      WHERE ${where} ORDER BY m.held_on DESC, m.created_at DESC LIMIT 300`, params);
  return rows;
}

module.exports = { pack, create, get, update, remove, list, history };
