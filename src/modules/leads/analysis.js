'use strict';
// Leads, lower half: which sources bring leads that win, how long a win takes, why leads are lost, and open leads
// that have sat in one stage too long.
const db = require('../../db/pool');
const { scopeFilter } = require('../../middleware/rbac');

const STUCK_DAYS = 21;

async function analysis(user) {
  const params = [];
  const scope = scopeFilter(user, params, { ownerCol: 'l.owner_user_id', branchCol: 'l.branch_id' });
  const [sources, lost, stuck, stages] = await Promise.all([
    db.query(`SELECT coalesce(nullif(l.source, ''), 'Not given') AS name, count(*)::int AS n,
                     count(*) FILTER (WHERE l.stage = 'won')::int AS won, count(*) FILTER (WHERE l.stage = 'lost')::int AS lost,
                     coalesce(sum(l.expected_amount) FILTER (WHERE l.stage = 'won'), 0)::float AS won_amt,
                     avg(extract(epoch FROM l.stage_changed_at - l.created_at) / 86400) FILTER (WHERE l.stage = 'won')::float AS days_to_win
                FROM leads l WHERE ${scope} GROUP BY 1 ORDER BY 2 DESC`, params),
    db.query(`SELECT coalesce(nullif(trim(l.lost_reason), ''), 'Not given') AS name, count(*)::int AS n
                FROM leads l WHERE ${scope} AND l.stage = 'lost' GROUP BY 1 ORDER BY 2 DESC LIMIT 10`, params),
    db.query(`SELECT l.id, l.name, l.stage, l.source, l.expected_amount::float AS amount, u.full_name AS rm,
                     (now()::date - coalesce(l.stage_changed_at, l.created_at)::date) AS days
                FROM leads l LEFT JOIN users u ON u.id = l.owner_user_id
               WHERE ${scope} AND l.stage NOT IN ('won','lost') AND coalesce(l.stage_changed_at, l.created_at) < now() - interval '${STUCK_DAYS} days'
               ORDER BY days DESC LIMIT 50`, params),
    db.query(`SELECT l.stage, count(*)::int AS n,
                     avg(now()::date - coalesce(l.stage_changed_at, l.created_at)::date)::float AS avg_days
                FROM leads l WHERE ${scope} AND l.stage NOT IN ('won','lost') GROUP BY 1`, params),
  ]);
  return { sources: sources.rows.map((s) => ({ ...s, winRate: s.won + s.lost ? (100 * s.won) / (s.won + s.lost) : null })),
    lost: lost.rows, stuck: stuck.rows, stuckDays: STUCK_DAYS, stages: stages.rows };
}

module.exports = { analysis };
