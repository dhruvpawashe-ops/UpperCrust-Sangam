'use strict';
// One place that answers "how much did each person do between two dates?".
// Used by targets, contests and the performance page so the numbers always agree.
//
// NJ metrics, when two reports bracket the period: the baseline is the last report before `from`
// (or the first report inside the period), compared with the last report on or before `to`.
// With only one report there is still a lot in it: FY-to-date sales columns, each client's latest
// SIP start date and implied NJ start date. Those fill what they can; the rest stays null.
// Activity metrics come from Sangam's own records within [from, to].
const db = require('../../db/pool');
const { fyStart } = require('../../lib/dates');
const { salesFy } = require('../../lib/salesFy');

const METRICS = Object.freeze({
  sip_gross:     { label: 'New SIPs (₹/month added)', money: true, source: 'nj' },
  sip_net:       { label: 'Net SIP change (₹/month)', money: true, source: 'nj' },
  lumpsum:       { label: 'Lumpsum net sales (₹)',    money: true, source: 'nj' },
  net_sales:     { label: 'Net sales (₹)',            money: true, source: 'nj' },
  aum_growth:    { label: 'AUM growth (₹)',           money: true, source: 'nj' },
  new_accounts:  { label: 'New accounts',             money: false, source: 'nj' },
  sips_started:  { label: 'SIPs started (clients)',   money: false, source: 'nj' },
  reviews:       { label: 'Quarterly reviews held',   money: false, source: 'crm' },
  clients_met:   { label: 'Clients met (reviews)',    money: false, source: 'crm' },
  interactions:  { label: 'Client interactions',      money: false, source: 'crm' },
  meetings:      { label: 'Meetings',                 money: false, source: 'crm' },
  conversions:   { label: 'Actions converted',        money: false, source: 'crm' },
  leads_won:     { label: 'Leads won',                money: false, source: 'crm' },
  tickets_raised:{ label: 'Tickets raised',           money: false, source: 'crm' },
});

async function basis(from, to) {
  const { rows: [b] } = await db.query(
    `SELECT
       (SELECT row_to_json(x) FROM (SELECT id, as_on_date, fy FROM import_batches WHERE status = 'committed' AND as_on_date < $1
          ORDER BY as_on_date DESC LIMIT 1) x) AS before,
       (SELECT row_to_json(x) FROM (SELECT id, as_on_date, fy FROM import_batches WHERE status = 'committed'
          AND as_on_date BETWEEN $1 AND $2 ORDER BY as_on_date LIMIT 1) x) AS first_in,
       (SELECT row_to_json(x) FROM (SELECT id, as_on_date, fy FROM import_batches WHERE status = 'committed' AND as_on_date <= $2
          ORDER BY as_on_date DESC LIMIT 1) x) AS last`, [from, to]);
  const start = b.before || b.first_in;
  if (!start || !b.last || start.id === b.last.id || b.last.as_on_date < from) return null;
  // The "(FY)" sales columns only move while their financial year is open. Same FY in both reports and
  // still running → the difference is the period's sales; FY changed between them → the new FY's total;
  // a closed FY in both → the columns are frozen and say nothing about this period.
  const sfStart = salesFy(start.fy); const sfEnd = salesFy(b.last.fy);
  const salesMode = !sfEnd ? 'none' : sfStart && sfStart.start === sfEnd.start ? (sfEnd.end >= from ? 'diff' : 'none') : 'total';
  return { startId: start.id, endId: b.last.id, startDate: start.as_on_date, endDate: b.last.as_on_date, salesMode };
}


// Counts that one report can answer for any period: clients whose latest SIP started, or who joined NJ, inside it.
async function datedCounts(batchId, userIds, from, to, values, which) {
  const { rows } = await db.query(
    `SELECT s.owner_user_id AS uid,
            count(*) FILTER (WHERE s.latest_sip_date BETWEEN $3 AND $4)::int AS sips_started,
            count(*) FILTER (WHERE i.nj_start_date BETWEEN $3 AND $4)::int AS new_accounts
       FROM investor_snapshots s JOIN investors i ON i.id = s.investor_id
      WHERE s.batch_id = $1 AND s.owner_user_id = ANY($2) GROUP BY s.owner_user_id`, [batchId, userIds, from, to]);
  for (const r of rows) for (const k of which) values[r.uid][k] = r[k];
}

// Only one NJ report reaches the period: use what that report states directly.
async function singleReport(userIds, from, to, values) {
  const nj = Object.entries(METRICS).filter(([, m]) => m.source === 'nj').map(([k]) => k);
  for (const id of userIds) for (const k of nj) values[id][k] = null;
  const { rows: [last] } = await db.query(
    `SELECT id, as_on_date, fy FROM import_batches WHERE status = 'committed' AND as_on_date <= $1 ORDER BY as_on_date DESC LIMIT 1`, [to]);
  if (!last || last.as_on_date < fyStart(to)) return null;
  for (const id of userIds) { values[id].sips_started = 0; values[id].new_accounts = 0; }
  await datedCounts(last.id, userIds, from, to, values, ['sips_started', 'new_accounts']);
  // The report's "(FY)" columns cover the financial year it was exported for; they answer a period only
  // when that whole year (or, for the running year, its start up to the report date) lies inside it.
  const sf = salesFy(last.fy);
  const fyFigures = !!sf && from <= sf.start && (to >= sf.end || last.as_on_date <= sf.end);
  if (fyFigures) {
    for (const id of userIds) { values[id].net_sales = 0; values[id].lumpsum = 0; }
    const { rows } = await db.query(
      `SELECT owner_user_id AS uid, sum(net_sales_fy) AS net_sales, sum(net_sales_fy - net_sip_sales_fy) AS lumpsum
         FROM investor_snapshots WHERE batch_id = $1 AND owner_user_id = ANY($2) GROUP BY owner_user_id`, [last.id, userIds]);
    for (const r of rows) Object.assign(values[r.uid], { net_sales: Number(r.net_sales), lumpsum: Number(r.lumpsum) });
  }
  return { single: true, endId: last.id, endDate: last.as_on_date, fyFigures, salesFy: sf };
}

/**
 * @returns {{ basis, values: { [userId]: { [metric]: number|null } } }}
 */
async function compute(userIds, from, to) {
  const values = Object.fromEntries(userIds.map((id) => [id, Object.fromEntries(Object.keys(METRICS).map((k) => [k, 0]))]));
  if (!userIds.length) return { basis: null, values };
  const base = await basis(from, to);

  if (base) {
    const { rows } = await db.query(
      `SELECT e.owner_user_id AS uid,
              sum(GREATEST(e.live_sip - coalesce(s.live_sip, 0), 0)) AS sip_gross,
              sum(e.live_sip - coalesce(s.live_sip, 0)) AS sip_net,
              sum(e.net_sales_fy - CASE WHEN $4 THEN coalesce(s.net_sales_fy, 0) ELSE 0 END) AS net_sales,
              sum(e.net_sip_sales_fy - CASE WHEN $4 THEN coalesce(s.net_sip_sales_fy, 0) ELSE 0 END) AS net_sip_sales,
              sum(e.total_aum - coalesce(s.total_aum, 0)) AS aum_growth
         FROM investor_snapshots e
         LEFT JOIN investor_snapshots s ON s.investor_id = e.investor_id AND s.batch_id = $2
        WHERE e.batch_id = $1 AND e.owner_user_id = ANY($3) GROUP BY e.owner_user_id`,
      [base.endId, base.startId, userIds, base.salesMode === 'diff']);
    for (const r of rows) {
      const sales = base.salesMode !== 'none';
      Object.assign(values[r.uid], { sip_gross: r.sip_gross, sip_net: r.sip_net, net_sales: sales ? r.net_sales : null,
        lumpsum: sales ? r.net_sales - r.net_sip_sales : null, aum_growth: r.aum_growth });
    }
    const { rows: na } = await db.query(
      `SELECT i.owner_user_id AS uid, count(*)::int AS n FROM investor_events ev
         JOIN import_batches b ON b.id = ev.batch_id AND b.status = 'committed'
         JOIN investors i ON i.id = ev.investor_id
        WHERE ev.event_type = 'new_investor' AND b.as_on_date > $1 AND b.as_on_date <= $2 AND i.owner_user_id = ANY($3)
        GROUP BY i.owner_user_id`, [base.startDate, base.endDate, userIds]);
    for (const r of na) values[r.uid].new_accounts = r.n;
  }
  const single = base ? null : await singleReport(userIds, from, to, values);
  if (base) await datedCounts(base.endId, userIds, from, to, values, ['sips_started']);

  const range = [userIds, from, to];
  const q = (sql) => db.query(sql, range).then((r) => r.rows);
  const [acts, revs, conv, leads, tix] = await Promise.all([
    q(`SELECT created_by AS uid, count(*) FILTER (WHERE type <> 'note')::int AS interactions,
              count(*) FILTER (WHERE type IN ('meeting','review'))::int AS meetings
         FROM activities WHERE created_by = ANY($1)
          AND occurred_at >= $2::date AND occurred_at < $3::date + 1 GROUP BY created_by`),
    q(`SELECT r.rm_user_id AS uid, count(DISTINCT r.id)::int AS reviews, count(DISTINCT rc.investor_id)::int AS clients_met
         FROM quarterly_reviews r JOIN review_coverage rc ON rc.review_id = r.id
        WHERE r.rm_user_id = ANY($1) AND r.meeting_date BETWEEN $2 AND $3 GROUP BY r.rm_user_id`),
    q(`SELECT owner_user_id AS uid, count(*)::int AS n FROM opportunities
        WHERE status = 'converted' AND owner_user_id = ANY($1)
          AND closed_at >= $2::date AND closed_at < $3::date + 1 GROUP BY owner_user_id`),
    q(`SELECT owner_user_id AS uid, count(*)::int AS n FROM leads
        WHERE stage = 'won' AND owner_user_id = ANY($1)
          AND stage_changed_at >= $2::date AND stage_changed_at < $3::date + 1 GROUP BY owner_user_id`),
    q(`SELECT raised_by AS uid, count(*)::int AS n FROM tickets
        WHERE raised_by = ANY($1) AND created_at >= $2::date AND created_at < $3::date + 1 GROUP BY raised_by`),
  ]);
  for (const r of acts) Object.assign(values[r.uid], { interactions: r.interactions, meetings: r.meetings });
  for (const r of revs) Object.assign(values[r.uid], { reviews: r.reviews, clients_met: r.clients_met });
  for (const r of conv) values[r.uid].conversions = r.n;
  for (const r of leads) values[r.uid].leads_won = r.n;
  for (const r of tix) values[r.uid].tickets_raised = r.n;
  return { basis: base || single, values };
}

module.exports = { METRICS, compute, basis };
