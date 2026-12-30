'use strict';
// Ops dashboard, lower half: tickets raised against resolved week by week, how long each request type really takes
// (typical and worst 10%), how long tickets sit waiting on each RM, when requests arrive (day and hour), and the
// rating each ops person gets.
const db = require('../../db/pool');

const WEEKS = 12;

async function analysis() {
  const [weeks, types, waiting, heat, ratings] = await Promise.all([
    db.query(`WITH w AS (SELECT generate_series(date_trunc('week', now()) - interval '${WEEKS - 1} weeks', date_trunc('week', now()), interval '1 week') AS w)
              SELECT to_char(w.w, 'YYYY-MM-DD') AS w,
                     (SELECT count(*) FROM tickets t WHERE date_trunc('week', t.created_at) = w.w)::int AS raised,
                     (SELECT count(*) FROM tickets t WHERE date_trunc('week', t.resolved_at) = w.w)::int AS resolved,
                     (SELECT count(*) FROM tickets t WHERE date_trunc('week', t.resolved_at) = w.w AND t.sla_breached)::int AS breached
                FROM w ORDER BY 1`),
    db.query(`SELECT c.name, count(*)::int AS n,
                     percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM t.resolved_at - t.created_at) / 3600)::float AS p50,
                     percentile_cont(0.9) WITHIN GROUP (ORDER BY extract(epoch FROM t.resolved_at - t.created_at) / 3600)::float AS p90,
                     (100.0 * count(*) FILTER (WHERE t.sla_breached) / count(*))::float AS breach_pct,
                     (100.0 * count(*) FILTER (WHERE t.reopen_count > 0) / count(*))::float AS reopen_pct
                FROM tickets t JOIN ticket_categories c ON c.id = t.category_id
               WHERE t.resolved_at IS NOT NULL AND t.created_at > now() - interval '180 days' GROUP BY c.name ORDER BY n DESC`),
    // Each spell in "waiting on RM" runs until the ticket's next status change (or now, if it is still waiting).
    db.query(`WITH s AS (SELECT e.ticket_id, e.to_status, e.created_at,
                                lead(e.created_at) OVER (PARTITION BY e.ticket_id ORDER BY e.created_at) AS until
                           FROM ticket_events e WHERE e.event = 'status' OR e.to_status IS NOT NULL)
              SELECT u.id, u.full_name AS rm, count(*)::int AS spells,
                     avg(extract(epoch FROM coalesce(s.until, now()) - s.created_at) / 3600)::float AS avg_h,
                     count(*) FILTER (WHERE s.until IS NULL AND t.status = 'pending_rm')::int AS waiting_now
                FROM s JOIN tickets t ON t.id = s.ticket_id JOIN users u ON u.id = t.rm_user_id
               WHERE s.to_status = 'pending_rm' AND s.created_at > now() - interval '180 days'
               GROUP BY u.id, u.full_name ORDER BY avg_h DESC`),
    db.query(`SELECT extract(isodow FROM t.created_at AT TIME ZONE 'Asia/Kolkata')::int AS d,
                     extract(hour FROM t.created_at AT TIME ZONE 'Asia/Kolkata')::int AS h, count(*)::int AS n
                FROM tickets t WHERE t.created_at > now() - interval '90 days' GROUP BY 1, 2`),
    db.query(`SELECT u.id, u.full_name AS name, count(t.rating)::int AS n, avg(t.rating)::float AS avg,
                     count(*) FILTER (WHERE t.rating <= 2)::int AS low
                FROM tickets t JOIN users u ON u.id = t.assigned_to
               WHERE t.rating IS NOT NULL AND t.created_at > now() - interval '180 days' GROUP BY u.id, u.full_name ORDER BY avg`),
  ]);
  return { weeks: weeks.rows, types: types.rows, waiting: waiting.rows, heat: heat.rows, ratings: ratings.rows };
}

module.exports = { analysis };
