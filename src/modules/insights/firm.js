'use strict';
const { SALES_IN } = require('../../middleware/rbac');
// Firm-wide book health for leaders, from the NJ report: where AUM growth came from, how concentrated each
// book is, PMS reach, how long clients have stayed, who left, and whether the data itself can be trusted.
const db = require('../../db/pool');
const B = require('../../config/business').lists;
const { addDays } = require('../../lib/dates');
const { latestBatch, lastTwoBatches, hasPms, pmsAum } = require('./scope');
const { scores } = require('./score');

const RMS = `SELECT u.id, u.full_name AS name, br.name AS branch FROM users u LEFT JOIN branches br ON br.id = u.branch_id
              WHERE u.is_active AND u.role IN ${SALES_IN}`;

// Per RM: book size, top-10 share, ₹1 Cr+ clients, largest client, PMS reach.
async function books() {
  const { rows } = await db.query(
    `WITH r AS (${RMS}),
     ranked AS (SELECT i.owner_user_id, i.name, i.total_aum, i.mf_aum, ${hasPms('i')} AS has_pms, ${pmsAum('i')} AS pms_val,
                       row_number() OVER (PARTITION BY i.owner_user_id ORDER BY i.total_aum DESC) AS rk
                  FROM investors i WHERE i.in_latest_feed AND i.owner_user_id IS NOT NULL)
     SELECT r.id, r.name, r.branch,
            count(k.*) FILTER (WHERE k.total_aum > 0)::int AS clients,
            coalesce(sum(k.total_aum), 0) AS aum,
            coalesce(sum(k.total_aum) FILTER (WHERE k.rk <= 10), 0) AS top10_aum,
            count(k.*) FILTER (WHERE k.total_aum >= ${B.bigClient})::int AS big_clients,
            max(k.name) FILTER (WHERE k.rk = 1) AS largest_name,
            coalesce(max(k.total_aum) FILTER (WHERE k.rk = 1), 0) AS largest_aum,
            count(k.*) FILTER (WHERE k.has_pms)::int AS pms_clients,
            coalesce(sum(k.pms_val), 0) AS pms_aum,
            count(k.*) FILTER (WHERE k.mf_aum >= ${B.pmsMinMfAum} AND NOT k.has_pms)::int AS pms_prospects
       FROM r LEFT JOIN ranked k ON k.owner_user_id = r.id
      GROUP BY r.id, r.name, r.branch ORDER BY aum DESC`);
  return rows.map((x) => {
    const aum = Number(x.aum) || 0;
    return { ...x, top10_share: aum ? (100 * x.top10_aum) / aum : null, largest_share: aum ? (100 * x.largest_aum) / aum : null,
      pms_client_pct: x.clients ? (100 * x.pms_clients) / x.clients : null };
  });
}

// AUM and SIP by how long clients have been with NJ — firm-wide and per branch.
async function vintage() {
  const bands = [['< 1 yr', 0, 1], ['1–3 yrs', 1, 3], ['3–5 yrs', 3, 5], ['5–10 yrs', 5, 10], ['10 yrs +', 10, 999]];
  const band = `CASE ${bands.map(([, lo, hi], k) => `WHEN i.nj_age_years >= ${lo} AND i.nj_age_years < ${hi} THEN ${k}`).join(' ')} END`;
  const { rows } = await db.query(
    `SELECT coalesce(br.name, 'Unassigned') AS branch, ${band} AS b, count(*) FILTER (WHERE i.total_aum > 0)::int AS n,
            coalesce(sum(i.total_aum), 0) AS aum, coalesce(sum(i.live_sip), 0) AS sip
       FROM investors i LEFT JOIN branches br ON br.id = i.branch_id
      WHERE i.in_latest_feed AND i.nj_age_years IS NOT NULL GROUP BY 1, 2`);
  const branches = [...new Set(rows.map((r) => r.branch))];
  const pick = (br, k, f) => rows.filter((r) => (br === null || r.branch === br) && r.b === k).reduce((a, r) => a + Number(r[f]), 0);
  return {
    bands: bands.map(([l]) => l),
    firm: bands.map((_, k) => ({ n: pick(null, k, 'n'), aum: pick(null, k, 'aum'), sip: pick(null, k, 'sip') })),
    branches: branches.map((br) => ({ branch: br, aum: bands.map((_, k) => pick(br, k, 'aum')) })),
  };
}

// Can the report be trusted? Names nobody owns, stale returns, missing dates, duplicates.
async function health(batch) {
  const asOn = batch?.as_on_date;
  const [unmapped, { rows: [c] }, dupes] = await Promise.all([
    db.query(`SELECT i.rm_code AS code, count(*)::int AS clients, coalesce(sum(i.total_aum), 0) AS aum
                FROM investors i WHERE i.in_latest_feed AND i.owner_user_id IS NULL GROUP BY 1 ORDER BY aum DESC`),
    db.query(`SELECT count(*) FILTER (WHERE xirr_as_on IS NOT NULL AND xirr_as_on < $1 AND total_aum > 0)::int AS stale_xirr,
                     count(*) FILTER (WHERE live_sip > 0 AND latest_sip_date IS NULL)::int AS sip_no_date,
                     count(*) FILTER (WHERE total_aum <= 0)::int AS zero_balance,
                     count(*) FILTER (WHERE total_aum > 0 AND xirr IS NULL)::int AS no_xirr,
                     count(*)::int AS total
                FROM investors WHERE in_latest_feed`, [asOn ? addDays(asOn, -B.staleXirrDays) : '1900-01-01']),
    db.query(`SELECT lower(i.name) AS key, min(i.name) AS name, count(DISTINCT i.household_id)::int AS families, count(*)::int AS rows,
                     coalesce(sum(i.total_aum), 0) AS aum
                FROM investors i WHERE i.in_latest_feed GROUP BY lower(i.name) HAVING count(DISTINCT i.household_id) > 1
               ORDER BY aum DESC LIMIT 50`),
  ]);
  return { ...c, staleDays: B.staleXirrDays, unmapped: unmapped.rows, duplicates: dupes.rows };
}

// Between the last two reports: new money vs market movement per RM, and who left. Null with one report.
async function bridge() {
  const [now, prev] = await lastTwoBatches();
  if (!prev) return null;
  const [{ rows }, { rows: churn }] = await Promise.all([
    db.query(
      `WITH d AS (
         SELECT coalesce(a.investor_id, p.investor_id) AS investor_id,
                coalesce(a.total_investment, 0) - coalesce(p.total_investment, 0) AS flows,
                coalesce(a.mf_aum, 0) - coalesce(p.mf_aum, 0) AS change
           FROM (SELECT * FROM investor_snapshots WHERE batch_id = $1) a
           FULL JOIN (SELECT * FROM investor_snapshots WHERE batch_id = $2) p ON p.investor_id = a.investor_id)
       SELECT u.id, u.full_name AS name, sum(d.flows) AS flows, sum(d.change) AS change, sum(d.change - d.flows) AS market
         FROM d JOIN investors i ON i.id = d.investor_id JOIN users u ON u.id = i.owner_user_id
        GROUP BY u.id, u.full_name ORDER BY sum(d.change) DESC`, [now.id, prev.id]),
    db.query(
      `SELECT i.id, i.name, u.full_name AS rm_name, p.mf_aum AS was_aum, coalesce(a.mf_aum, 0) AS now_aum
         FROM (SELECT * FROM investor_snapshots WHERE batch_id = $2 AND mf_aum > 0) p
         LEFT JOIN (SELECT * FROM investor_snapshots WHERE batch_id = $1) a ON a.investor_id = p.investor_id
         JOIN investors i ON i.id = p.investor_id LEFT JOIN users u ON u.id = i.owner_user_id
        WHERE coalesce(a.mf_aum, 0) <= 0 ORDER BY p.mf_aum DESC LIMIT 200`, [now.id, prev.id]),
  ]);
  return { from: prev.as_on_date, to: now.as_on_date, rows, churn };
}

async function firm() {
  const batch = await latestBatch();
  const [list, vin, hl, br] = await Promise.all([books(), vintage(), health(batch), bridge()]);
  const sc = await scores(list.map((r) => r.id));
  const rms = list.map((r) => ({ ...r, health: sc[r.id] || null }));
  return { asOn: batch?.as_on_date || null, rms, vintage: vin, health: hl, bridge: br, settings: B };
}

module.exports = { firm };
