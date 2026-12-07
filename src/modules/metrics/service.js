'use strict';
// One place that answers "how much did each person do between two dates?".
// Used by targets, contests and the performance page so the numbers always agree.
//
// Money metrics come from NJ snapshots: the baseline is the last report before `from`
// (or the first report inside the period), compared with the last report on or before `to`.
// Activity metrics come from Sangam's own records within [from, to].
const db = require('../../db/pool');
const { fyStart } = require('../../lib/dates');

const METRICS = Object.freeze({
  sip_gross:     { label: 'New SIPs (₹/month added)', money: true, source: 'nj' },
  sip_net:       { label: 'Net SIP change (₹/month)', money: true, source: 'nj' },
  lumpsum:       { label: 'Lumpsum net sales (₹)',    money: true, source: 'nj' },
  net_sales:     { label: 'Net sales (₹)',            money: true, source: 'nj' },
  aum_growth:    { label: 'AUM growth (₹)',           money: true, source: 'nj' },
  new_accounts:  { label: 'New accounts',             money: false, source: 'nj' },
  reviews:       { label: 'Quarterly reviews held',   money: false, source: 'crm' },
  clients_met:   { label: 'Clients met (reviews)',    money: false, source: 'crm' },
  interactions:  { label: 'Client interactions',      money: false, source: 'crm' },
  meetings:      { label: 'Meetings',                 money: false, source: 'crm' },
  conversions:   { label: 'Actions converted',        money: false, source: 'crm' },
  leads_won:     { label: 'Leads won',                money: false, source: 'crm' },
  tickets_raised:{ label: 'Service requests raised',  money: false, source: 'crm' },
});

async function basis(from, to) {
  const { rows: [b] } = await db.query(
    `SELECT
       (SELECT row_to_json(x) FROM (SELECT id, as_on_date FROM import_batches WHERE status = 'committed' AND as_on_date < $1
          ORDER BY as_on_date DESC LIMIT 1) x) AS before,
       (SELECT row_to_json(x) FROM (SELECT id, as_on_date FROM import_batches WHERE status = 'committed'
          AND as_on_date BETWEEN $1 AND $2 ORDER BY as_on_date LIMIT 1) x) AS first_in,
       (SELECT row_to_json(x) FROM (SELECT id, as_on_date FROM import_batches WHERE status = 'committed' AND as_on_date <= $2
          ORDER BY as_on_date DESC LIMIT 1) x) AS last`, [from, to]);
  const start = b.before || b.first_in;
  if (!start || !b.last || start.id === b.last.id || b.last.as_on_date < from) return null;
  return {
    startId: start.id, endId: b.last.id, startDate: start.as_on_date, endDate: b.last.as_on_date,
    sameFy: fyStart(start.as_on_date) === fyStart(b.last.as_on_date),
  };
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
      [base.endId, base.startId, userIds, base.sameFy]);
    for (const r of rows) {
      Object.assign(values[r.uid], { sip_gross: r.sip_gross, sip_net: r.sip_net, net_sales: r.net_sales,
        lumpsum: r.net_sales - r.net_sip_sales, aum_growth: r.aum_growth });
    }
    const { rows: na } = await db.query(
      `SELECT i.owner_user_id AS uid, count(*)::int AS n FROM investor_events ev
         JOIN import_batches b ON b.id = ev.batch_id AND b.status = 'committed'
         JOIN investors i ON i.id = ev.investor_id
        WHERE ev.event_type = 'new_investor' AND b.as_on_date > $1 AND b.as_on_date <= $2 AND i.owner_user_id = ANY($3)
        GROUP BY i.owner_user_id`, [base.startDate, base.endDate, userIds]);
    for (const r of na) values[r.uid].new_accounts = r.n;
  } else {
    for (const id of userIds) for (const [k, m] of Object.entries(METRICS)) if (m.source === 'nj') values[id][k] = null;
  }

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
  return { basis: base, values };
}

module.exports = { METRICS, compute, basis };
