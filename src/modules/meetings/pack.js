'use strict';
// Everything about one RM for a review meeting, gathered in one call: who they are, their book and how it moved,
// where they rank, their SIP health, what they did in the period against the team, targets, the clients that need
// attention, and what was agreed last time.
const db = require('../../db/pool');
const { ACTIVE_SQL: TICKET_ACTIVE } = require('../tickets/statuses');
const insights = require('../insights/service');
const lists = require('../insights/lists');
const { scores } = require('../insights/score');
const metrics = require('../metrics/service');
const sips = require('../sips/service');
const targets = require('../targets/service');
const cockpit = require('../cockpit/service');
const { forbidden, notFound } = require('../../lib/errors');

const monthsBetween = (from, to) => {
  const out = []; let y = Number(from.slice(0, 4)); let m = Number(from.slice(5, 7));
  const end = Number(to.slice(0, 4)) * 12 + Number(to.slice(5, 7));
  while (y * 12 + m <= end && out.length < 12) { out.push(`${y}-${String(m).padStart(2, '0')}-01`); m += 1; if (m > 12) { m = 1; y += 1; } }
  return out;
};

async function assertTeam(user, rmId) {
  const team = await targets.teamUserIds(user);
  if (!team.includes(rmId)) throw forbidden('This RM is not in your team');
  return team;
}

async function profile(rmId) {
  const { rows: [u] } = await db.query(
    `SELECT u.id, u.full_name, u.role, u.username, u.email, u.phone, u.created_at, u.last_login_at, b.name AS branch,
            m.full_name AS manager
       FROM users u LEFT JOIN branches b ON b.id = u.branch_id LEFT JOIN users m ON m.id = u.manager_id WHERE u.id = $1`, [rmId]);
  if (!u) throw notFound('RM not found');
  return u;
}

// Work in the period: tasks, actions, tickets and leads.
async function work(rmId, from, to) {
  const [{ rows: [t] }, { rows: [o] }, { rows: [k] }, { rows: [l] }] = await Promise.all([
    db.query(`SELECT count(*) FILTER (WHERE status IN ('open','in_progress'))::int AS open,
                     count(*) FILTER (WHERE status IN ('open','in_progress') AND due_at < now())::int AS overdue,
                     count(*) FILTER (WHERE status = 'done' AND completed_at::date BETWEEN $2 AND $3)::int AS done,
                     count(*) FILTER (WHERE created_at::date BETWEEN $2 AND $3)::int AS created
                FROM tasks WHERE assigned_to = $1`, [rmId, from, to]),
    db.query(`SELECT count(*) FILTER (WHERE status IN ('open','in_progress'))::int AS open,
                     count(*) FILTER (WHERE status = 'converted' AND closed_at::date BETWEEN $2 AND $3)::int AS won,
                     count(*) FILTER (WHERE status IN ('lost','dismissed') AND closed_at::date BETWEEN $2 AND $3)::int AS lost,
                     count(*) FILTER (WHERE status = 'expired' AND closed_at::date BETWEEN $2 AND $3)::int AS expired,
                     coalesce(sum(potential_value) FILTER (WHERE status IN ('open','in_progress')), 0) AS open_value
                FROM opportunities WHERE owner_user_id = $1`, [rmId, from, to]),
    db.query(`SELECT count(*) FILTER (WHERE raised_by = $1 AND created_at::date BETWEEN $2 AND $3)::int AS raised,
                     count(*) FILTER (WHERE assigned_to = $1 AND status IN ${TICKET_ACTIVE})::int AS waiting_on_them,
                     count(*) FILTER (WHERE assigned_to = $1 AND status IN ('open','in_progress','pending_amc') AND due_at < now())::int AS overdue
                FROM tickets`, [rmId, from, to]),
    db.query(`SELECT count(*) FILTER (WHERE created_at::date BETWEEN $2 AND $3)::int AS created,
                     count(*) FILTER (WHERE stage = 'won' AND updated_at::date BETWEEN $2 AND $3)::int AS won,
                     count(*) FILTER (WHERE stage NOT IN ('won','lost'))::int AS open
                FROM leads WHERE owner_user_id = $1`, [rmId, from, to]),
  ]);
  return { tasks: t, actions: o, tickets: k, leads: l };
}

// The biggest clients the RM has not spoken to in 90 days.
async function quiet(rmId) {
  const { rows } = await db.query(
    `SELECT id, name, tier, total_aum, live_sip, last_contacted_at FROM investors
      WHERE in_latest_feed AND owner_user_id = $1 AND total_aum > 0
        AND (last_contacted_at IS NULL OR last_contacted_at < now() - interval '90 days')
      ORDER BY total_aum DESC LIMIT 10`, [rmId]);
  const { rows: [c] } = await db.query(
    `SELECT count(*)::int AS n, coalesce(sum(total_aum), 0) AS aum FROM investors
      WHERE in_latest_feed AND owner_user_id = $1 AND total_aum > 0
        AND (last_contacted_at IS NULL OR last_contacted_at < now() - interval '90 days')`, [rmId]);
  return { count: c.n, aum: c.aum, top: rows };
}

async function history(rmId) {
  const { rows } = await db.query(
    `SELECT m.id, m.held_on, m.period_from, m.period_to, m.rating, m.strengths, m.concerns, m.notes, m.next_meeting, m.snapshot,
            h.full_name AS held_by_name,
            coalesce((SELECT json_agg(json_build_object('id', t.id, 'title', t.title, 'status', t.status, 'due_at', t.due_at,
                       'completed_at', t.completed_at) ORDER BY t.due_at) FROM tasks t WHERE t.meeting_id = m.id), '[]') AS actions
       FROM rm_meetings m JOIN users h ON h.id = m.held_by
      WHERE m.rm_id = $1 AND m.deleted_at IS NULL ORDER BY m.held_on DESC, m.created_at DESC LIMIT 6`, [rmId]);
  return rows;
}

async function pack(user, rmId, { from, to }) {
  const team = await assertTeam(user, rmId);
  const months = monthsBetween(from, to);
  const [who, book, lb, sc, sipOv, sipBounce, sipClosed, attention, act, teamAct, jobs, quietClients, trend, past, monthTargets] = await Promise.all([
    profile(rmId),
    insights.book(user, rmId),
    insights.leaderboard(),
    scores([rmId]),
    sips.overview(user, { userId: rmId }),
    sips.bounces(user, { userId: rmId }),
    sips.closed(user, { userId: rmId }),
    lists.counts(user, rmId),
    metrics.compute([rmId], from, to),
    metrics.compute(team, from, to),
    work(rmId, from, to),
    quiet(rmId),
    cockpit.trends(user, rmId),
    history(rmId),
    Promise.all(months.map(async (m) => {
      const p = await targets.progress(user, m);
      return { month: m, row: p.rows.find((r) => r.userId === rmId) || null, labels: p.metrics };
    })),
  ]);
  // Team average for each activity measure in the same period.
  const teamAvg = {};
  for (const k of Object.keys(metrics.METRICS)) {
    const vals = team.map((id) => teamAct.values[id]?.[k]).filter((v) => v !== null && v !== undefined);
    teamAvg[k] = vals.length ? vals.reduce((a, b) => a + Number(b), 0) / vals.length : null;
  }
  return {
    period: { from, to }, rm: who, book, leaderboard: lb, score: sc[rmId] || null,
    sips: { overview: sipOv, bounces: sipBounce.rows.slice(0, 10), bounceCount: sipBounce.rows.length, closed: sipClosed.slice(0, 10), closedCount: sipClosed.length },
    attention, quiet: quietClients,
    activity: { basis: act.basis, values: act.values[rmId], teamAvg, labels: Object.fromEntries(Object.entries(metrics.METRICS).map(([k, v]) => [k, v.label])),
      money: Object.fromEntries(Object.entries(metrics.METRICS).map(([k, v]) => [k, v.money])) },
    work: jobs, trend: trend.points, history: past,
    targets: monthTargets.filter((t) => t.row && t.row.metrics.some((m) => m.target !== null)),
  };
}

// Key numbers kept with a meeting, so the next meeting can show what moved since.
function snapshotOf(p) {
  const t = p.book?.totals || {};
  const me = p.leaderboard.rows.find((r) => r.id === p.rm.id) || {};
  return { aum: t.aum ?? null, live_sip: t.live_sip ?? null, clients: t.clients ?? null, sip_clients: t.sip_clients ?? null,
    score: p.score?.score ?? null, net_sip_fy: me.net_sip_fy ?? null, bounce_rate: me.bounce_rate ?? null,
    quiet: p.quiet.count, open_actions: p.work.actions.open, overdue_tasks: p.work.tasks.overdue };
}

module.exports = { pack, snapshotOf, assertTeam, history };
