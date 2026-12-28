'use strict';
// Steps inside a task. Ticking steps moves the task's progress; ticking the last one finishes the task.
const { badRequest, notFound } = require('../../lib/errors');

async function list(c, taskId) {
  const { rows } = await c.query(
    `SELECT s.id, s.title, s.position, s.done_at, u.full_name AS done_by FROM task_steps s
       LEFT JOIN users u ON u.id = s.done_by WHERE s.task_id = $1 ORDER BY s.position, s.created_at`, [taskId]);
  return rows;
}

async function add(c, taskId, titles) {
  const clean = titles.map((t) => String(t).trim()).filter(Boolean);
  if (!clean.length) return;
  const { rows: [{ n }] } = await c.query('SELECT coalesce(max(position), -1)::int AS n FROM task_steps WHERE task_id = $1', [taskId]);
  const { rows: [{ total }] } = await c.query('SELECT count(*)::int AS total FROM task_steps WHERE task_id = $1', [taskId]);
  if (total + clean.length > 30) throw badRequest('A task can have up to 30 steps');
  await c.query(
    `INSERT INTO task_steps (task_id, title, position) SELECT $1, t, $3 + o FROM unnest($2::text[]) WITH ORDINALITY AS x(t, o)`,
    [taskId, clean, n]);
}

async function get(c, taskId, stepId) {
  const { rows: [s] } = await c.query('SELECT * FROM task_steps WHERE id = $1 AND task_id = $2', [stepId, taskId]);
  if (!s) throw notFound('Step not found');
  return s;
}

async function setDone(c, taskId, stepId, done, userId) {
  const s = await get(c, taskId, stepId);
  await c.query('UPDATE task_steps SET done_at = $2, done_by = $3 WHERE id = $1',
    [s.id, done ? new Date() : null, done ? userId : null]);
  return s;
}

async function rename(c, taskId, stepId, title) {
  await get(c, taskId, stepId);
  await c.query('UPDATE task_steps SET title = $2 WHERE id = $1', [stepId, title.trim()]);
}

async function remove(c, taskId, stepId) {
  await get(c, taskId, stepId);
  await c.query('DELETE FROM task_steps WHERE id = $1', [stepId]);
}

// Progress from the steps, or null when the task has none.
async function progress(c, taskId) {
  const { rows: [r] } = await c.query(
    'SELECT count(*)::int AS total, count(done_at)::int AS done FROM task_steps WHERE task_id = $1', [taskId]);
  return r.total ? Math.round((100 * r.done) / r.total) : null;
}

// A repeat of a task starts with the same steps, none ticked.
async function copy(c, fromId, toId) {
  await c.query(
    'INSERT INTO task_steps (task_id, title, position) SELECT $2, title, position FROM task_steps WHERE task_id = $1', [fromId, toId]);
}

module.exports = { list, add, setDone, rename, remove, progress, copy };
