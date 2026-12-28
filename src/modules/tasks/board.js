'use strict';
// Ops team board: for each person in operations, what is on their plate today.
const db = require('../../db/pool');

async function opsBoard() {
  const { rows } = await db.query(
    `SELECT u.id, u.full_name, u.role,
            count(t.id) FILTER (WHERE t.status IN ('open','in_progress'))::int AS open,
            count(t.id) FILTER (WHERE t.status IN ('open','in_progress') AND t.due_at < now())::int AS overdue,
            count(t.id) FILTER (WHERE t.status IN ('open','in_progress')
                                  AND (t.due_at AT TIME ZONE 'Asia/Kolkata')::date = (now() AT TIME ZONE 'Asia/Kolkata')::date)::int AS today,
            count(t.id) FILTER (WHERE t.status IN ('open','in_progress') AND t.waiting_on IS NOT NULL)::int AS waiting,
            count(t.id) FILTER (WHERE t.status = 'done' AND t.completed_at > now() - interval '7 days')::int AS done_week,
            (SELECT count(*)::int FROM tickets k WHERE k.assigned_to = u.id
                AND k.status IN ('open','in_progress','pending_client','pending_rm','pending_amc')) AS tickets
       FROM users u LEFT JOIN tasks t ON t.assigned_to = u.id
      WHERE u.is_active AND u.role IN ('ops_manager','ops_executive')
      GROUP BY u.id ORDER BY u.role = 'ops_manager', u.full_name`);
  return rows;
}

module.exports = { opsBoard };
