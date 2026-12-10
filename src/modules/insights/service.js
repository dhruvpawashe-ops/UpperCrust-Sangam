'use strict';
const { SALES_IN } = require('../../middleware/rbac');
// Book analytics straight from the latest NJ report: what each RM's book looks like today, how it
// was built (SIP start dates, client start dates) and how RMs compare. One report is enough for all of it.
const db = require('../../db/pool');
const { latestBatch, ownerScope, hasPms, pmsAum } = require('./scope');
const { fyQuarter, fyStart, todayIST, addDays } = require('../../lib/dates');
const { salesFy } = require('../../lib/salesFy');

const FROM = `FROM investor_snapshots s JOIN investors i ON i.id = s.investor_id`;

const BANDS = {
  aum: [['< ₹1 L', 0, 1e5], ['₹1–5 L', 1e5, 5e5], ['₹5–10 L', 5e5, 1e6], ['₹10–25 L', 1e6, 25e5], ['₹25–50 L', 25e5, 5e6], ['₹50 L–1 Cr', 5e6, 1e7], ['₹1 Cr +', 1e7, null]],
  sip: [['₹1–2k', 1, 2000], ['₹2–5k', 2000, 5000], ['₹5–10k', 5000, 10000], ['₹10–25k', 10000, 25000], ['₹25k +', 25000, null]],
  xirr: [['Below 0%', null, 0], ['0–6%', 0, 6], ['6–10%', 6, 10], ['10–14%', 10, 14], ['14–18%', 14, 18], ['18% +', 18, null]],
  equity: [['0–25%', 0, 25], ['25–50%', 25, 50], ['50–75%', 50, 75], ['75–100%', 75, 100.01]],
  vintage: [['< 1 yr', 0, 1], ['1–3 yrs', 1, 3], ['3–5 yrs', 3, 5], ['5–10 yrs', 5, 10], ['10 yrs +', 10, null]],
};
const bandCase = (col, bands) => `CASE ${bands.map(([l, lo, hi], k) => `WHEN ${[lo !== null && `${col} >= ${lo}`, hi !== null && `${col} < ${hi}`].filter(Boolean).join(' AND ')} THEN ${k}`).join(' ')} END`;

async function distribution(batchId, where, params, col, bands, filter = 'TRUE') {
  const { rows } = await db.query(
    `SELECT ${bandCase(col, bands)} AS b, count(*)::int AS n, coalesce(sum(s.total_aum), 0) AS aum
       ${FROM} WHERE s.batch_id = $1 AND ${where} AND ${filter} GROUP BY 1`, [batchId, ...params]);
  return bands.map(([label], k) => { const r = rows.find((x) => x.b === k); return { label, n: r?.n || 0, aum: r?.aum || 0 }; });
}

async function book(user, userId) {
  const batch = await latestBatch();
  if (!batch) return { batch: null };
  const params = [];
  const where = ownerScope(user, userId || null, params).replace(/\$(\d+)/g, (_, n) => `$${Number(n) + 1}`);
  const all = [batch.id, ...params];
  const today = todayIST();
  const fy = fyStart(today);
  const monthFrom = `${addDays(today, -365).slice(0, 7)}-01`;

  const [{ rows: [t] }, months, sipMonths, top, tiers] = await Promise.all([
    db.query(
      `SELECT count(*) FILTER (WHERE (s.total_aum > 0 OR s.live_sip > 0))::int AS clients, count(DISTINCT i.household_id) FILTER (WHERE (s.total_aum > 0 OR s.live_sip > 0))::int AS families,
              coalesce(sum(s.total_aum),0) AS aum, coalesce(sum(s.mf_aum),0) AS mf_aum, coalesce(sum(s.equity_aum),0) AS equity_aum,
              coalesce(sum(s.total_investment),0) AS invested, coalesce(sum(s.net_investment),0) AS net_investment,
              coalesce(sum(s.live_sip),0) AS live_sip, coalesce(sum(s.topup_sip),0) AS topup_sip, coalesce(sum(s.elss_sip),0) AS elss_sip,
              count(*) FILTER (WHERE s.live_sip > 0)::int AS sip_clients,
              count(*) FILTER (WHERE s.total_aum <= 0)::int AS zero_aum,
              coalesce(sum(s.active_ewa),0)::int AS ewa,
              coalesce(sum(s.net_sales_fy),0) AS fy_net_sales, coalesce(sum(s.net_sip_sales_fy),0) AS fy_net_sip,
              coalesce(sum(s.live_sip_fy),0) AS fy_sip_inflow, coalesce(sum(s.tax_sales_fy),0) AS fy_tax_sales,
              count(*) FILTER (WHERE s.net_sales_fy > 0)::int AS fy_buyers, count(*) FILTER (WHERE s.net_sales_fy < 0)::int AS fy_sellers,
              sum(s.xirr * s.mf_aum) FILTER (WHERE s.xirr IS NOT NULL AND s.mf_aum > 0) / NULLIF(sum(s.mf_aum) FILTER (WHERE s.xirr IS NOT NULL AND s.mf_aum > 0), 0) AS xirr,
              count(*) FILTER (WHERE s.latest_sip_date >= $${all.length + 1})::int AS sips_started_fy,
              count(*) FILTER (WHERE i.nj_start_date >= $${all.length + 1} AND (s.total_aum > 0 OR s.live_sip > 0))::int AS new_clients_fy,
              count(*) FILTER (WHERE s.latest_sip_date >= $${all.length + 2})::int AS sips_started_90,
              count(*) FILTER (WHERE i.nj_start_date >= $${all.length + 2} AND (s.total_aum > 0 OR s.live_sip > 0))::int AS new_clients_90
         ${FROM} WHERE s.batch_id = $1 AND ${where}`, [...all, fy, addDays(today, -90)]),
    db.query(
      `SELECT to_char(i.nj_start_date, 'YYYY-MM') AS m, count(*)::int AS n, coalesce(sum(s.total_aum),0) AS aum
         ${FROM} WHERE s.batch_id = $1 AND ${where} AND i.nj_start_date >= $${all.length + 1} AND (s.total_aum > 0 OR s.live_sip > 0) GROUP BY 1`, [...all, monthFrom]),
    db.query(
      `SELECT to_char(s.latest_sip_date, 'YYYY-MM') AS m, count(*)::int AS n, coalesce(sum(s.live_sip),0) AS sip
         ${FROM} WHERE s.batch_id = $1 AND ${where} AND s.latest_sip_date >= $${all.length + 1} GROUP BY 1`, [...all, monthFrom]),
    db.query(
      `SELECT i.id, i.name, s.total_aum, s.live_sip, s.xirr ${FROM} WHERE s.batch_id = $1 AND ${where}
        ORDER BY s.total_aum DESC LIMIT 10`, all),
    db.query(
      `SELECT coalesce(i.tier, 'dormant') AS tier, count(*)::int AS n, coalesce(sum(s.total_aum),0) AS aum
         ${FROM} WHERE s.batch_id = $1 AND ${where} GROUP BY 1`, all),
  ]);
  const [aumBands, sipBands, xirrBands, equityBands, vintage] = await Promise.all([
    distribution(batch.id, where, params, 's.total_aum', BANDS.aum, 's.total_aum > 0'),
    distribution(batch.id, where, params, 's.live_sip', BANDS.sip, 's.live_sip > 0'),
    distribution(batch.id, where, params, 's.xirr', BANDS.xirr, 's.xirr IS NOT NULL AND s.mf_aum > 0'),
    distribution(batch.id, where, params, 's.equity_pct', BANDS.equity, 's.mf_aum > 0'),
    distribution(batch.id, where, params, 's.nj_age_years', BANDS.vintage, 's.total_aum > 0'),
  ]);
  const monthList = [];
  for (let d = new Date(`${monthFrom}T00:00:00Z`); monthList.length < 13; d.setUTCMonth(d.getUTCMonth() + 1)) monthList.push(d.toISOString().slice(0, 7));
  const series = (rows, key) => monthList.map((m) => Number(rows.find((r) => r.m === m)?.[key] || 0));
  const top10 = top.rows.reduce((a, r) => a + Number(r.total_aum), 0);
  return {
    batch: { asOn: batch.as_on_date, salesFy: salesFy(batch.fy) },
    totals: { ...t, gain: Number(t.mf_aum) - Number(t.invested), top10Share: Number(t.aum) ? (100 * top10) / Number(t.aum) : null },
    fyStart: fy,
    monthly: { months: monthList, newClients: series(months.rows, 'n'), newClientsAum: series(months.rows, 'aum'),
      sipsStarted: series(sipMonths.rows, 'n'), sipsStartedAmount: series(sipMonths.rows, 'sip') },
    tiers: tiers.rows, bands: { aum: aumBands, sip: sipBands, xirr: xirrBands, equity: equityBands, vintage },
    topClients: top.rows,
  };
}

// Every RM side by side, from the latest report plus this quarter's activity in Sangam.
async function leaderboard() {
  const batch = await latestBatch();
  const today = todayIST();
  const q = fyQuarter(today);
  const { rows } = await db.query(
    `WITH book AS (
       SELECT i.owner_user_id AS uid, count(*) FILTER (WHERE (s.total_aum > 0 OR s.live_sip > 0))::int AS clients, sum(s.total_aum) AS aum, sum(s.live_sip) AS live_sip,
              count(*) FILTER (WHERE s.live_sip > 0)::int AS sip_clients, sum(s.mf_aum) - sum(s.total_investment) AS gain,
              sum(s.equity_aum) / NULLIF(sum(s.mf_aum), 0) * 100 AS equity_pct,
              sum(s.xirr * s.mf_aum) FILTER (WHERE s.xirr IS NOT NULL AND s.mf_aum > 0) / NULLIF(sum(s.mf_aum) FILTER (WHERE s.xirr IS NOT NULL AND s.mf_aum > 0), 0) AS xirr,
              sum(s.net_sales_fy) AS fy_net_sales, sum(s.net_sales_fy - s.net_sip_sales_fy) AS fy_lumpsum,
              sum(s.live_sip_fy) AS fy_sip_inflow, sum(s.tax_sales_fy) AS fy_tax_sales, sum(s.active_ewa)::int AS ewa,
              count(*) FILTER (WHERE s.latest_sip_date >= $2)::int AS sips_started_fy,
              count(*) FILTER (WHERE s.latest_sip_date >= $3)::int AS sips_started_90,
              coalesce(sum(s.live_sip) FILTER (WHERE s.latest_sip_date >= $2), 0) AS sip_added_fy,
              count(*) FILTER (WHERE i.nj_start_date >= $2 AND (s.total_aum > 0 OR s.live_sip > 0))::int AS new_clients_fy,
              count(*) FILTER (WHERE ${hasPms('i')})::int AS pms_clients,
              coalesce(sum(${pmsAum('i')}), 0) AS pms_aum,
              -- Investor List measures (null when only Business Insight reports are loaded)
              sum(s.gross_sales_fy) AS gross_fy, sum(s.redemptions_fy) AS redemptions_fy,
              sum(s.sip_gross_fy) AS sip_gross_fy, sum(s.sip_closed_fy) AS sip_closed_fy, sum(s.sip_change_2y) AS sip_change_2y,
              sum(s.sip_aum) AS sip_aum, sum(s.live_sip_count)::int AS sip_count, sum(s.mf_aum) AS mf_sum,
              count(*) FILTER (WHERE s.mf_aum > 0)::int AS active_clients,
              sum(coalesce(s.debt_aum, 0) + coalesce(s.gold_aum, 0) + coalesce(s.cash_aum, 0)) FILTER (WHERE s.debt_aum IS NOT NULL) AS non_equity,
              count(*) FILTER (WHERE s.mf_aum > 0 AND i.mobile_enc IS NOT NULL AND i.dob IS NOT NULL AND i.pan_last4 IS NOT NULL)::int AS complete_clients,
              bool_or(s.sip_gross_fy IS NOT NULL) AS has_list
         FROM investor_snapshots s JOIN investors i ON i.id = s.investor_id
        WHERE s.batch_id = $1 GROUP BY i.owner_user_id),
     sb AS (
       SELECT i.owner_user_id AS uid, count(*)::int AS debits, count(*) FILTER (WHERE t.status = 'cancelled')::int AS bounced
         FROM sip_txns t JOIN investors i ON i.id = t.investor_id
        WHERE t.is_sip AND t.batch_id = (SELECT id FROM sip_batches WHERE status = 'committed' ORDER BY committed_at DESC LIMIT 1)
        GROUP BY 1),
     crm AS (
       SELECT u.id AS uid,
              (SELECT count(DISTINCT rc.investor_id) FROM quarterly_reviews r JOIN review_coverage rc ON rc.review_id = r.id
                WHERE r.rm_user_id = u.id AND r.meeting_date BETWEEN $4 AND $5)::int AS q_met,
              (SELECT count(*) FROM activities a WHERE a.created_by = u.id AND a.type <> 'note' AND a.occurred_at >= now() - interval '30 days')::int AS calls_30,
              (SELECT count(*) FROM opportunities o WHERE o.owner_user_id = u.id AND o.status = 'converted' AND o.closed_at >= now() - interval '30 days')::int AS won_30
         FROM users u)
     SELECT u.id, u.full_name, u.role, b.name AS branch, book.*, crm.q_met, crm.calls_30, crm.won_30,
            CASE WHEN book.clients > 0 THEN round(100.0 * crm.q_met / book.clients) END AS q_coverage,
            CASE WHEN book.has_list AND book.gross_fy > 0 THEN round(100 * book.redemptions_fy / book.gross_fy, 1) END AS redemption_ratio,
            CASE WHEN book.has_list THEN book.sip_gross_fy - book.sip_closed_fy END AS net_sip_fy,
            CASE WHEN book.has_list AND book.mf_sum > 0 THEN round(100 * book.sip_aum / book.mf_sum, 1) END AS sip_share,
            CASE WHEN book.has_list AND book.sip_clients > 0 THEN round(book.sip_count::numeric / book.sip_clients, 1) END AS sips_per_client,
            CASE WHEN book.clients > 0 THEN round(100.0 * book.active_clients / book.clients, 1) END AS activation,
            CASE WHEN book.has_list AND book.mf_sum > 0 THEN round(100 * book.non_equity / book.mf_sum, 1) END AS non_equity_share,
            CASE WHEN book.active_clients > 0 THEN round(100.0 * book.complete_clients / book.active_clients, 1) END AS data_complete,
            sb.debits, sb.bounced, CASE WHEN sb.debits > 0 THEN round(100.0 * sb.bounced / sb.debits, 2) END AS bounce_rate
       FROM users u JOIN book ON book.uid = u.id JOIN crm ON crm.uid = u.id LEFT JOIN branches b ON b.id = u.branch_id
       LEFT JOIN sb ON sb.uid = u.id
      WHERE u.is_active AND u.role IN ${SALES_IN}
      ORDER BY book.aum DESC`,
    [batch?.id || null, fyStart(today), addDays(today, -90), q.start, q.end]);
  return { asOn: batch?.as_on_date || null, salesFy: salesFy(batch?.fy), quarter: q, fyStart: fyStart(today), rows };
}

module.exports = { book, leaderboard };
