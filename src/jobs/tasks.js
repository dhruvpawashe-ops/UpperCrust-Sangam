'use strict';
const { SALES_IN } = require('../middleware/rbac');
// Automation: the "auto mode". Each job is idempotent (safe to run twice) via dedupe keys.
const db = require('../db/pool');
const { notify, toRoles } = require('../modules/notifications/service');
const engine = require('../modules/opportunities/engine');
const contests = require('../modules/contests/service');
const milestones = require('../modules/milestones/service');
const B = require('../config/business');
const { todayIST, fyQuarter, addDays } = require('../lib/dates');

// Ticket SLA: mark breaches, escalate to ops managers, then to admin at 2× SLA.
async function ticketSla() {
  const { rows: breached } = await db.query(
    `UPDATE tickets SET sla_breached = true, escalation_level = GREATEST(escalation_level, 1), updated_at = now()
      WHERE status IN ('open','in_progress','pending_amc') AND due_at < now() AND escalation_level = 0
      RETURNING id, number, subject, assigned_to`);
  for (const t of breached) {
    await db.query(`INSERT INTO ticket_events (ticket_id, event, meta) VALUES ($1,'sla_breached','{}')`, [t.id]);
    await notify(db, { userId: t.assigned_to, type: 'sla', link: `/requests/${t.id}`, dedupeKey: `sla1:${t.id}`,
      title: `SLA breached: ${t.number}`, body: t.subject });
    await toRoles(db, ['ops_manager'], { type: 'sla', link: `/requests/${t.id}`, dedupeKey: `sla1:${t.id}`,
      title: `SLA breached: ${t.number}`, body: t.subject });
    // A ticket sent to a colleague also escalates to that colleague's manager.
    const { rows: [m] } = await db.query(
      `SELECT u.manager_id FROM users u WHERE u.id = $1 AND u.role NOT IN ('ops_manager', 'ops_executive') AND u.manager_id IS NOT NULL`, [t.assigned_to]);
    if (m) {
      await notify(db, { userId: m.manager_id, type: 'sla', link: `/requests/${t.id}`, dedupeKey: `slam:${t.id}`,
        title: `Overdue ticket in your team: ${t.number}`, body: t.subject });
      await db.query('UPDATE tickets SET manager_alerted_at = now() WHERE id = $1', [t.id]);
    }
  }
  const { rows: lvl2 } = await db.query(
    `UPDATE tickets t SET escalation_level = 2, updated_at = now()
       FROM ticket_categories c
      WHERE c.id = t.category_id AND t.status IN ('open','in_progress','pending_amc') AND t.escalation_level = 1
        AND now() > t.created_at + make_interval(mins => t.sla_paused_minutes)
                    + make_interval(hours => c.sla_hours * $1)
      RETURNING t.id, t.number, t.subject`, [B.tickets.escalateLevel2AtSlaMultiple]);
  for (const t of lvl2) {
    await db.query(`INSERT INTO ticket_events (ticket_id, event, meta) VALUES ($1,'escalated','{"level":2}')`, [t.id]);
    await toRoles(db, ['admin'], { type: 'sla', link: `/requests/${t.id}`, dedupeKey: `sla2:${t.id}`,
      title: `Escalation: ${t.number} is at 2× SLA`, body: t.subject });
  }
  return { breached: breached.length, escalated: lvl2.length };
}

// Resolved tickets nobody confirmed are closed automatically.
async function autoCloseTickets() {
  const { rows } = await db.query(
    `UPDATE tickets SET status = 'closed', closed_at = now(), updated_at = now()
      WHERE status = 'resolved' AND resolved_at < now() - make_interval(hours => $1) RETURNING id`,
    [B.tickets.autoCloseResolvedAfterHours]);
  for (const t of rows) {
    await db.query(`INSERT INTO ticket_events (ticket_id, event, from_status, to_status) VALUES ($1,'auto_closed','resolved','closed')`, [t.id]);
  }
  return { closed: rows.length };
}

// Overdue tasks: remind assignee; escalate to manager after N hours.
async function overdueTasks() {
  const today = todayIST();
  const { rows: due } = await db.query(
    `SELECT t.id, t.title, t.assigned_to, u.role FROM tasks t JOIN users u ON u.id = t.assigned_to
      WHERE t.status IN ('open','in_progress') AND t.due_at < now()`);
  for (const t of due) {
    const link = ['ops_manager', 'ops_executive'].includes(t.role) ? '/my-todo' : '/todo?tab=tasks';
    await notify(db, { userId: t.assigned_to, type: 'task', link, dedupeKey: `task_overdue:${t.id}:${today}`,
      title: `Overdue: ${t.title}` });
  }
  const { rows: esc } = await db.query(
    `UPDATE tasks t SET escalated_at = now() FROM users u
      WHERE u.id = t.assigned_to AND t.status IN ('open','in_progress') AND t.escalated_at IS NULL
        AND t.due_at < now() - make_interval(hours => $1) AND u.manager_id IS NOT NULL
      RETURNING t.id, t.title, u.full_name, u.manager_id`, [B.tasks.escalateAfterHours]);
  for (const t of esc) {
    await notify(db, { userId: t.manager_id, type: 'escalation', link: '/tasks', dedupeKey: `task_esc:${t.id}`,
      title: `${t.full_name} has an overdue task`, body: t.title });
  }
  return { reminded: due.length, escalated: esc.length };
}

// Daily: re-run the engine (review cadence, ELSS season) against today's date.
async function dailyEngine() {
  const { rows: [b] } = await db.query(
    `SELECT id FROM import_batches WHERE status = 'committed' ORDER BY as_on_date DESC LIMIT 1`);
  if (!b) return { skipped: 'no data yet' };
  return db.tx((c) => engine.sync(c, { asOn: todayIST(), batchId: b.id, events: [] }));
}

// Event alerts the RM ignored for 30 days stop cluttering the list (they stay in history).
async function expireStaleAlerts() {
  const { rowCount } = await db.query(
    `UPDATE opportunities SET status = 'expired', closed_at = now(), closed_reason = 'No action in 30 days',
            system_closed = true, updated_at = now()
      WHERE persistent AND status = 'open' AND created_at < now() - interval '30 days'`);
  return { expired: rowCount };
}

// Morning digest for every RM.
async function dailyDigest() {
  const today = todayIST();
  const { rows } = await db.query(
    `SELECT u.id,
            (SELECT count(*) FROM tasks t WHERE t.assigned_to = u.id AND t.status IN ('open','in_progress')
               AND t.due_at < (now() AT TIME ZONE 'Asia/Kolkata')::date + 1)::int AS tasks,
            (SELECT count(*) FROM opportunities o WHERE o.owner_user_id = u.id AND o.status IN ('open','in_progress')
               AND o.priority = 1)::int AS hot,
            (SELECT count(*) FROM leads l WHERE l.owner_user_id = u.id AND l.stage NOT IN ('won','lost')
               AND l.next_followup_at < now() + interval '1 day')::int AS leads
       FROM users u WHERE u.is_active AND u.role IN ${SALES_IN}`);
  for (const r of rows) {
    if (!r.tasks && !r.hot && !r.leads) continue;
    await notify(db, { userId: r.id, type: 'digest', link: '/today', dedupeKey: `digest:${today}`,
      title: 'Your day', body: `${r.tasks} task(s) due · ${r.hot} high-priority opportunities · ${r.leads} lead follow-up(s)` });
  }
  return { users: rows.length };
}

// Weekly in the last month of each quarter: tell every RM (and their manager) who is still unmet.
async function quarterlyCoverageReminder() {
  const today = todayIST();
  const q = fyQuarter(today);
  if (today < addDays(q.end, -B.reviews.remindLastDaysOfQuarter)) return { skipped: 'not in reminder window' };
  if (new Date(`${today}T00:00:00Z`).getUTCDay() !== 1) return { skipped: 'reminders go out on Mondays' };
  const { rows } = await db.query(
    `SELECT u.id, u.full_name, u.manager_id, count(i.id)::int AS clients,
            count(i.id) FILTER (WHERE NOT EXISTS (SELECT 1 FROM review_coverage rc WHERE rc.investor_id = i.id AND rc.quarter = $1))::int AS pending
       FROM users u JOIN investors i ON i.owner_user_id = u.id AND i.in_latest_feed AND i.total_aum > 0
      WHERE u.is_active GROUP BY u.id`, [q.code]);
  for (const r of rows.filter((x) => x.pending > 0)) {
    const body = `${r.pending} of ${r.clients} clients not met yet in ${q.label}. Quarter ends ${q.end}.`;
    await notify(db, { userId: r.id, type: 'review', link: '/reviews', dedupeKey: `qrem:${q.code}:${today}`,
      title: 'Quarterly reviews pending', body });
    if (r.manager_id) {
      await notify(db, { userId: r.manager_id, type: 'review', link: '/reviews', dedupeKey: `qrem:${q.code}:${today}:${r.id}`,
        title: `${r.full_name}: quarterly reviews pending`, body });
    }
  }
  return { reminded: rows.filter((x) => x.pending > 0).length };
}

// Daily: close contests whose end date has passed and announce winners.
const closeContests = () => contests.closeEnded();

// Daily: bounces paid later (a make-up can arrive in a later report) and follow-ups with nothing left to chase.
const sipRecoveries = () => db.tx((c) => require('../modules/sips/recovery').reconcile(c));

// Daily at 9 am: birthdays, anniversaries and the other morning milestones for the team feed.
const milestonesDaily = () => milestones.daily();

module.exports = { sipRecoveries, milestonesDaily, closeContests, quarterlyCoverageReminder, ticketSla, autoCloseTickets, overdueTasks, dailyEngine, expireStaleAlerts, dailyDigest };
