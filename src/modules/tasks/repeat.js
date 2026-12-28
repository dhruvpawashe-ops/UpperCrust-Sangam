'use strict';
// Repeating tasks: finishing (or cancelling) one occurrence lines up the next, due one day, week or month later.
const steps = require('./steps');

const STEP = { daily: '1 day', weekly: '7 days', monthly: '1 month' };
const LABEL = { daily: 'every day', weekly: 'every week', monthly: 'every month' };

async function next(c, t) {
  if (!t.repeat || !STEP[t.repeat]) return null;
  // Due on the next date after the old due date that is still in the future, so a late finish doesn't stack up copies.
  const { rows: [n] } = await c.query(
    `INSERT INTO tasks (title, description, priority, due_at, assigned_to, created_by, investor_id, ticket_id,
                        given_by, given_by_name, given_on, repeat, repeat_of)
     SELECT title, description, priority,
            due_at + $2::interval * greatest(1, ceil(extract(epoch FROM now() - due_at) / extract(epoch FROM $2::interval)))::int,
            assigned_to, created_by, investor_id, ticket_id, given_by, given_by_name, (now() AT TIME ZONE 'Asia/Kolkata')::date, repeat, id
       FROM tasks WHERE id = $1
     ON CONFLICT (repeat_of) WHERE repeat_of IS NOT NULL DO NOTHING
     RETURNING id, due_at`, [t.id, STEP[t.repeat]]);
  if (n) await steps.copy(c, t.id, n.id);
  return n || null;
}

module.exports = { next, LABEL };
