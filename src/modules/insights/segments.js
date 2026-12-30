'use strict';
// Client segments, from the latest NJ report: how the book splits by size, which clients moved up or down a size band
// since the report before, how recently the book was contacted, equity mix, returns and age; and two call lists —
// dormant clients (money with us, nothing happening) and big holders with a small SIP.
const db = require('../../db/pool');
const { ownerScope, lastTwoBatches } = require('./scope');

const L = 1e5; const CR = 1e7;
const BANDS = [['Under ₹1 L', 0, L], ['₹1–5 L', L, 5 * L], ['₹5–25 L', 5 * L, 25 * L], ['₹25 L–1 Cr', 25 * L, CR], ['₹1–5 Cr', CR, 5 * CR], ['₹5 Cr+', 5 * CR, 1e15]];
const band = (col) => `CASE ${BANDS.map(([n, lo, hi]) => `WHEN ${col} >= ${lo} AND ${col} < ${hi} THEN '${n}'`).join(' ')} END`;
const DORMANT_MIN = L; const DORMANT_DAYS = 180;
const GAP_MIN = 25 * L; const GAP_SIP_PCT = 0.25; // monthly SIP under 0.25% of AUM
const sumBy = (rows, names) => names.map((name) => rows.find((r) => r.name === name) || { name, n: 0, aum: 0, sip: 0 });

async function segments(user, { userId }) {
  const params = [];
  const scope = ownerScope(user, userId || null, params);
  const I = `FROM investors i WHERE i.in_latest_feed AND i.total_aum > 0 AND ${scope}`;
  const grp = (expr) => db.query(`SELECT ${expr} AS name, count(*)::int AS n, sum(i.total_aum)::float AS aum, coalesce(sum(i.live_sip), 0)::float AS sip ${I} GROUP BY 1`, params);
  const two = await lastTwoBatches();
  const fresh = `EXISTS (SELECT 1 FROM mf_txns x WHERE x.investor_id = i.id AND x.kind IN ('sip','lumpsum','nfo')
                   AND x.txn_date > (SELECT max(txn_date) FROM mf_txns) - ${DORMANT_DAYS})`;
  const [bands, contact, equity, xirr, age, moves, dormant, gap, txnsLoaded] = await Promise.all([
    grp(band('i.total_aum')),
    grp(`CASE WHEN i.last_contacted_at IS NULL THEN 'Never logged' WHEN i.last_contacted_at > now() - interval '30 days' THEN 'Last 30 days'
              WHEN i.last_contacted_at > now() - interval '90 days' THEN '31–90 days' WHEN i.last_contacted_at > now() - interval '180 days' THEN '91–180 days'
              ELSE 'Over 180 days' END`),
    grp(`CASE WHEN i.equity_pct IS NULL THEN 'Not given' WHEN i.equity_pct < 25 THEN 'Under 25%' WHEN i.equity_pct < 50 THEN '25–50%'
              WHEN i.equity_pct < 75 THEN '50–75%' WHEN i.equity_pct < 90 THEN '75–90%' ELSE '90% and above' END`),
    grp(`CASE WHEN i.xirr IS NULL THEN 'Not given' WHEN i.xirr < 0 THEN 'Negative' WHEN i.xirr < 8 THEN '0–8%' WHEN i.xirr < 12 THEN '8–12%'
              WHEN i.xirr < 18 THEN '12–18%' ELSE '18% and above' END`),
    grp(`CASE WHEN i.age_years IS NULL THEN 'Not given' WHEN i.age_years < 30 THEN 'Under 30' WHEN i.age_years < 45 THEN '30–44'
              WHEN i.age_years < 60 THEN '45–59' ELSE '60 and above' END`),
    two.length < 2 ? { rows: [] } : db.query(
      `SELECT ${band('a.total_aum')} AS was, ${band('b.total_aum')} AS now, count(*)::int AS n
         FROM investor_snapshots a JOIN investor_snapshots b ON b.investor_id = a.investor_id AND b.batch_id = $${params.length + 2}
         JOIN investors i ON i.id = a.investor_id
        WHERE a.batch_id = $${params.length + 1} AND a.total_aum > 0 AND b.total_aum > 0 AND ${scope} GROUP BY 1, 2`, [...params, two[1].id, two[0].id]),
    db.query(`SELECT i.id, i.name, u.full_name AS rm, i.total_aum::float AS aum, i.latest_sip_date, i.last_contacted_at
                FROM investors i LEFT JOIN users u ON u.id = i.owner_user_id
               WHERE i.in_latest_feed AND ${scope} AND i.total_aum >= ${DORMANT_MIN} AND coalesce(i.live_sip, 0) <= 0
                 AND coalesce(i.gross_sales_fy, 0) <= 0 AND NOT ${fresh}
                 AND (i.last_contacted_at IS NULL OR i.last_contacted_at < now() - interval '90 days')
               ORDER BY i.total_aum DESC`, params),
    db.query(`SELECT i.id, i.name, u.full_name AS rm, i.total_aum::float AS aum, coalesce(i.live_sip, 0)::float AS sip
                FROM investors i LEFT JOIN users u ON u.id = i.owner_user_id
               WHERE i.in_latest_feed AND ${scope} AND i.total_aum >= ${GAP_MIN} AND coalesce(i.live_sip, 0) < i.total_aum * ${GAP_SIP_PCT / 100}
               ORDER BY i.total_aum DESC`, params),
    db.query(`SELECT EXISTS (SELECT 1 FROM mf_txns) AS t`),
  ]);
  const names = BANDS.map((b) => b[0]);
  const up = moves.rows.filter((m) => names.indexOf(m.now) > names.indexOf(m.was));
  const down = moves.rows.filter((m) => names.indexOf(m.now) < names.indexOf(m.was));
  const tot = (rows) => ({ n: rows.length, aum: rows.reduce((s, r) => s + r.aum, 0) });
  return {
    bands: sumBy(bands.rows, names),
    contact: sumBy(contact.rows, ['Last 30 days', '31–90 days', '91–180 days', 'Over 180 days', 'Never logged']),
    equity: sumBy(equity.rows, ['Under 25%', '25–50%', '50–75%', '75–90%', '90% and above', 'Not given']),
    xirr: sumBy(xirr.rows, ['Negative', '0–8%', '8–12%', '12–18%', '18% and above', 'Not given']),
    age: sumBy(age.rows, ['Under 30', '30–44', '45–59', '60 and above', 'Not given']),
    moves: two.length < 2 ? null : { from: two[1].as_on_date, to: two[0].as_on_date, bands: names, cells: moves.rows,
      up: up.reduce((s, m) => s + m.n, 0), down: down.reduce((s, m) => s + m.n, 0) },
    dormant: { ...tot(dormant.rows), rows: dormant.rows.slice(0, 200), minAum: DORMANT_MIN, days: DORMANT_DAYS, usesTxns: txnsLoaded.rows[0].t },
    gap: { ...tot(gap.rows), rows: gap.rows.slice(0, 200), minAum: GAP_MIN, pct: GAP_SIP_PCT },
  };
}

module.exports = { segments };
