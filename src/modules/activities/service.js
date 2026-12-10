'use strict';
const { SALES_IN } = require('../../middleware/rbac');
// Read-only dashboards. Every query is scoped to what the caller may see.
const db = require('../../db/pool');
const { scopeFilter } = require('../../middleware/rbac');
const { tiers } = require('../../config/business');
const { fyQuarter, todayIST } = require('../../lib/dates');

const invScope = (user, params, alias = 'i') =>
  scopeFilter(user, params, { ownerCol: `${alias}.owner_user_id`, branchCol: `${alias}.branch_id` });

async function overview(user) {
  const p1 = [];
  const scope = invScope(user, p1);
  const { rows: [book] } = await db.query(
    `SELECT count(*) FILTER (WHERE (total_aum > 0 OR live_sip > 0))::int AS investors, count(DISTINCT household_id) FILTER (WHERE (total_aum > 0 OR live_sip > 0))::int AS households,
            count(*) FILTER (WHERE NOT (total_aum > 0 OR live_sip > 0))::int AS zero_balance,
            coalesce(sum(total_aum),0) AS total_aum, coalesce(sum(mf_aum),0) AS mf_aum,
            coalesce(sum(equity_aum),0) AS equity_aum, coalesce(sum(live_sip),0) AS live_sip,
            count(*) FILTER (WHERE live_sip > 0)::int AS sip_investors,
            coalesce(sum(net_sales_fy),0) AS net_sales_fy, coalesce(sum(net_sip_sales_fy),0) AS net_sip_sales_fy,
            coalesce(sum(lumpsum_gap),0) AS lumpsum_gap, coalesce(sum(sip_gap),0) AS sip_gap,
            count(*) FILTER (WHERE mf_aum <= 0)::int AS dormant,
            count(*) FILTER (WHERE mf_aum > 0 AND live_sip = 0)::int AS no_sip,
            count(*) FILTER (WHERE active_ewa = 0 AND mf_aum > 0)::int AS no_ewa,
            count(*) FILTER (WHERE total_aum > 0 AND (last_contacted_at IS NULL OR last_contacted_at < now() - interval '90 days'))::int AS not_contacted_90
       FROM investors i WHERE in_latest_feed AND ${scope}`, p1);

  const p2 = [];
  const { rows: tierRows } = await db.query(
    `SELECT tier, count(*)::int AS n, coalesce(sum(total_aum),0) AS aum, coalesce(sum(live_sip),0) AS sip
       FROM investors i WHERE in_latest_feed AND (total_aum > 0 OR live_sip > 0) AND ${invScope(user, p2)} GROUP BY tier`, p2);
  const tierOrder = tiers.map((t) => t.code);
  tierRows.sort((a, b) => tierOrder.indexOf(a.tier) - tierOrder.indexOf(b.tier));

  // Trend: one point per committed report, scoped by who owned the client at that date.
  const p3 = [];
  const snapScope = scopeFilter(user, p3, { ownerCol: 's.owner_user_id', branchCol: 'su.branch_id' });
  const { rows: trend } = await db.query(
    `SELECT s.as_on_date, coalesce(sum(s.total_aum),0) AS total_aum, coalesce(sum(s.live_sip),0) AS live_sip,
            coalesce(sum(s.net_sales_fy),0) AS net_sales_fy, count(*) FILTER (WHERE s.total_aum > 0 OR s.live_sip > 0)::int AS investors
       FROM investor_snapshots s JOIN import_batches b ON b.id = s.batch_id AND b.status = 'committed'
       LEFT JOIN users su ON su.id = s.owner_user_id
      WHERE ${snapScope} GROUP BY s.as_on_date ORDER BY s.as_on_date DESC LIMIT 52`, p3);
  trend.reverse();

  const p4 = [];
  const oScope = scopeFilter(user, p4, { ownerCol: 'o.owner_user_id', branchCol: 'ou.branch_id' });
  const { rows: pipeline } = await db.query(
    `SELECT o.kind, count(*)::int AS n, coalesce(sum(o.potential_value),0) AS value,
            count(*) FILTER (WHERE o.due_date < current_date)::int AS overdue,
            count(*) FILTER (WHERE o.priority = 1)::int AS hot
       FROM opportunities o LEFT JOIN users ou ON ou.id = o.owner_user_id
      WHERE o.status IN ('open','in_progress') AND ${oScope} GROUP BY o.kind`, p4);

  const { rows: [mine] } = await db.query(
    `SELECT (SELECT count(*) FROM tasks WHERE assigned_to = $1 AND status IN ('open','in_progress'))::int AS tasks_open,
            (SELECT count(*) FROM tasks WHERE assigned_to = $1 AND status IN ('open','in_progress') AND due_at < now())::int AS tasks_overdue,
            (SELECT count(*) FROM tasks WHERE assigned_to = $1 AND status IN ('open','in_progress')
                AND due_at::date = (now() AT TIME ZONE 'Asia/Kolkata')::date)::int AS tasks_today,
            (SELECT count(*) FROM tickets WHERE (rm_user_id = $1 OR raised_by = $1 OR assigned_to = $1)
                AND status IN ('open','in_progress','pending_client','pending_amc'))::int AS tickets_open,
            (SELECT count(*) FROM leads WHERE owner_user_id = $1 AND stage NOT IN ('won','lost'))::int AS leads_open`,
    [user.id]);

  const { rows: [latest] } = await db.query(
    `SELECT as_on_date, committed_at FROM import_batches WHERE status = 'committed' ORDER BY as_on_date DESC LIMIT 1`);

  return { asOn: latest?.as_on_date || null, loadedAt: latest?.committed_at || null, book, tiers: tierRows,
    trend, pipeline, mine };
}

async function changes(user, { limit = 100 }) {
  const params = [];
  const scope = invScope(user, params);
  params.push(limit);
  const { rows } = await db.query(
    `SELECT e.event_type, e.amount, e.old_value, e.new_value, b.as_on_date, i.id AS investor_id, i.name AS investor,
            u.full_name AS rm_name
       FROM investor_events e
       JOIN import_batches b ON b.id = e.batch_id AND b.status = 'committed'
       JOIN investors i ON i.id = e.investor_id LEFT JOIN users u ON u.id = i.owner_user_id
      WHERE ${scope} AND b.id = (SELECT id FROM import_batches WHERE status = 'committed' ORDER BY as_on_date DESC LIMIT 1)
      ORDER BY e.amount DESC NULLS LAST LIMIT $${params.length}`, params);
  const counts = rows.reduce((m, r) => ({ ...m, [r.event_type]: (m[r.event_type] || 0) + 1 }), {});
  return { counts, rows };
}

// Accountability board: one row per RM.
async function leaderboard(user) {
  const quarter = fyQuarter(todayIST());
  const params = [quarter.code];
  let where = `u.is_active AND u.role IN ${SALES_IN}`;
  if (user.role === 'branch_manager') { params.push(user.branch_id); where += ` AND u.branch_id = $${params.length}`; }
  const { rows } = await db.query(
    `WITH book AS (
        SELECT owner_user_id AS uid, count(*) FILTER (WHERE (total_aum > 0 OR live_sip > 0))::int AS investors, sum(total_aum) AS aum, sum(live_sip) AS sip,
               sum(net_sales_fy) AS net_sales_fy, sum(lumpsum_gap) AS gap,
               count(*) FILTER (WHERE tier IN ('platinum','gold'))::int AS key_clients,
               count(*) FILTER (WHERE tier IN ('platinum','gold') AND last_review_at > now() - interval '120 days')::int AS key_reviewed
          FROM investors WHERE in_latest_feed GROUP BY owner_user_id),
      opp AS (
        SELECT owner_user_id AS uid,
               count(*) FILTER (WHERE status IN ('open','in_progress'))::int AS open,
               count(*) FILTER (WHERE status IN ('open','in_progress') AND due_date < current_date)::int AS overdue,
               count(*) FILTER (WHERE status = 'open' AND first_action_at IS NULL AND created_at < now() - interval '7 days')::int AS untouched,
               count(*) FILTER (WHERE status = 'converted' AND closed_at > now() - interval '30 days')::int AS converted_30d,
               count(*) FILTER (WHERE status = 'converted' AND closed_at > now() - interval '30 days' AND NOT system_closed)::int AS converted_by_rm_30d
          FROM opportunities GROUP BY owner_user_id),
      act AS (
        SELECT created_by AS uid, count(*) FILTER (WHERE type <> 'note')::int AS activities_30d,
               count(*) FILTER (WHERE type = 'meeting')::int AS meetings_30d, max(occurred_at) AS last_activity
          FROM activities WHERE occurred_at > now() - interval '30 days' GROUP BY created_by),
      tsk AS (
        SELECT assigned_to AS uid, count(*) FILTER (WHERE status IN ('open','in_progress') AND due_at < now())::int AS tasks_overdue
          FROM tasks GROUP BY assigned_to),
      qr AS (
        SELECT i.owner_user_id AS uid, count(*)::int AS q_clients,
               count(*) FILTER (WHERE EXISTS (SELECT 1 FROM review_coverage rc WHERE rc.investor_id = i.id AND rc.quarter = $1))::int AS q_met
          FROM investors i WHERE i.in_latest_feed AND i.total_aum > 0 GROUP BY i.owner_user_id),
      lds AS (
        SELECT owner_user_id AS uid, count(*) FILTER (WHERE stage NOT IN ('won','lost'))::int AS leads_open,
               count(*) FILTER (WHERE stage = 'won' AND stage_changed_at > now() - interval '30 days')::int AS leads_won_30d
          FROM leads GROUP BY owner_user_id)
     SELECT u.id, u.full_name, u.role, b.name AS branch,
            coalesce(book.investors,0) AS investors, coalesce(book.aum,0) AS aum, coalesce(book.sip,0) AS sip,
            coalesce(book.net_sales_fy,0) AS net_sales_fy, coalesce(book.gap,0) AS gap,
            coalesce(book.key_clients,0) AS key_clients, coalesce(book.key_reviewed,0) AS key_reviewed,
            coalesce(opp.open,0) AS opp_open, coalesce(opp.overdue,0) AS opp_overdue, coalesce(opp.untouched,0) AS opp_untouched,
            coalesce(opp.converted_30d,0) AS converted_30d, coalesce(opp.converted_by_rm_30d,0) AS converted_by_rm_30d,
            coalesce(act.activities_30d,0) AS activities_30d, coalesce(act.meetings_30d,0) AS meetings_30d, act.last_activity,
            coalesce(tsk.tasks_overdue,0) AS tasks_overdue,
            coalesce(lds.leads_open,0) AS leads_open, coalesce(lds.leads_won_30d,0) AS leads_won_30d,
            coalesce(qr.q_clients,0) AS q_clients, coalesce(qr.q_met,0) AS q_met
       FROM users u LEFT JOIN branches b ON b.id = u.branch_id
       LEFT JOIN book ON book.uid = u.id LEFT JOIN opp ON opp.uid = u.id LEFT JOIN act ON act.uid = u.id
       LEFT JOIN tsk ON tsk.uid = u.id LEFT JOIN lds ON lds.uid = u.id LEFT JOIN qr ON qr.uid = u.id
      WHERE ${where} ORDER BY aum DESC`, params);

  // Discipline score (0-100): rewards working the pipeline, punishes neglect. Transparent and simple.
  // Quarterly coverage is judged against how much of the quarter has passed.
  const qStart = new Date(quarter.start); const qEnd = new Date(quarter.end);
  const elapsed = Math.min(1, Math.max(0.05, (Date.now() - qStart) / (qEnd - qStart)));
  for (const r of rows) {
    const reviewCov = r.key_clients ? r.key_reviewed / r.key_clients : 1;
    const qCov = r.q_clients ? r.q_met / r.q_clients : 1;
    const overdueRatio = r.opp_open ? (r.opp_overdue + r.opp_untouched) / (2 * r.opp_open) : 0;
    const activity = Math.min(1, r.activities_30d / 60);
    r.review_coverage = Math.round(reviewCov * 100);
    r.q_coverage = Math.round(qCov * 100);
    r.discipline = Math.round(100 * (0.25 * activity + 0.35 * Math.min(1, qCov / elapsed) + 0.15 * reviewCov
      + 0.25 * (1 - overdueRatio)) - Math.min(15, r.tasks_overdue));
  }

  const { rows: [unassigned] } = await db.query(
    `SELECT count(*) FILTER (WHERE (total_aum > 0 OR live_sip > 0))::int AS investors, coalesce(sum(total_aum),0) AS aum
       FROM investors WHERE in_latest_feed AND owner_user_id IS NULL`);
  return { rows, unassigned, quarter };
}

async function concentration(user) {
  const params = [];
  const scope = invScope(user, params);
  const { rows } = await db.query(
    `WITH b AS (SELECT i.id, i.name, i.total_aum, h.name AS household FROM investors i
                  LEFT JOIN households h ON h.id = i.household_id WHERE i.in_latest_feed AND ${scope}),
          t AS (SELECT nullif(sum(total_aum),0) AS tot FROM b)
     SELECT b.id, b.name, b.household, b.total_aum, round(100 * b.total_aum / t.tot, 2) AS pct
       FROM b, t ORDER BY b.total_aum DESC LIMIT 20`, params);
  const p2 = [];
  const { rows: hh } = await db.query(
    `SELECT h.id, h.name, count(*)::int AS members, sum(i.total_aum) AS aum, sum(i.live_sip) AS sip
       FROM investors i JOIN households h ON h.id = i.household_id
      WHERE i.in_latest_feed AND ${invScope(user, p2)} GROUP BY h.id ORDER BY aum DESC LIMIT 20`, p2);
  return { topClients: rows, topHouseholds: hh };
}

async function ops() {
  const [byStatus, byCategory, sla, load, aging] = await Promise.all([
    db.query(`SELECT status, count(*)::int AS n FROM tickets GROUP BY status`),
    db.query(`SELECT c.name, count(*)::int AS n,
                     count(*) FILTER (WHERE t.status IN ('open','in_progress','pending_client','pending_amc'))::int AS active,
                     round(avg(extract(epoch FROM t.resolved_at - t.created_at) / 3600) FILTER (WHERE t.resolved_at IS NOT NULL)::numeric, 1) AS avg_hours
                FROM tickets t JOIN ticket_categories c ON c.id = t.category_id
               WHERE t.created_at > now() - interval '90 days' GROUP BY c.name ORDER BY n DESC`),
    db.query(`SELECT count(*)::int AS resolved,
                     count(*) FILTER (WHERE NOT sla_breached)::int AS within_sla,
                     round(avg(extract(epoch FROM first_response_at - created_at) / 3600)::numeric, 1) AS avg_first_response_h,
                     round(avg(extract(epoch FROM resolved_at - created_at) / 3600)::numeric, 1) AS avg_resolution_h,
                     sum(reopen_count)::int AS reopens
                FROM tickets WHERE resolved_at > now() - interval '30 days'`),
    db.query(`SELECT u.id, u.full_name, u.role,
                     count(t.id) FILTER (WHERE t.status IN ('open','in_progress','pending_client','pending_amc'))::int AS active,
                     count(t.id) FILTER (WHERE t.status IN ('open','in_progress','pending_amc') AND t.due_at < now())::int AS overdue,
                     count(t.id) FILTER (WHERE t.resolved_at > now() - interval '30 days')::int AS resolved_30d,
                     count(t.id) FILTER (WHERE t.resolved_at > now() - interval '30 days' AND t.sla_breached)::int AS breached_30d
                FROM users u LEFT JOIN tickets t ON t.assigned_to = u.id
               WHERE u.is_active AND u.role IN ('ops_manager','ops_executive') GROUP BY u.id ORDER BY active DESC`),
    db.query(`SELECT CASE WHEN age < interval '1 day' THEN '< 1 day' WHEN age < interval '3 days' THEN '1–3 days'
                          WHEN age < interval '7 days' THEN '3–7 days' ELSE '> 7 days' END AS bucket, count(*)::int AS n
                FROM (SELECT now() - created_at AS age FROM tickets
                       WHERE status IN ('open','in_progress','pending_client','pending_amc')) x
               GROUP BY 1`),
  ]);
  const s = sla.rows[0];
  return { byStatus: byStatus.rows, byCategory: byCategory.rows, load: load.rows, aging: aging.rows,
    sla: { ...s, compliance: s.resolved ? Math.round((100 * s.within_sla) / s.resolved) : null } };
}

module.exports = { overview, changes, leaderboard, concentration, ops };
