'use strict';
// The deeper analysis behind the Transactions page tabs: trends over time (with the same period a year earlier),
// fund categories and fund houses, how long SIPs survive, money taken out soon after it was put in, and an RM
// scorecard. All from loaded NJ transactions, scoped like the rest of the page.
const db = require('../../db/pool');
const { where, FROM, coverage } = require('./service');
const { AMC_SQL, CATEGORY_SQL } = require('./schemes');
const { STOP_GAP_DAYS } = require('./insights');

const FRESH = `('sip','lumpsum','nfo')`;
const OUT = `('redemption','swp')`;
const SIP_KEY = `coalesce(t.investor_id::text, lower(t.investor_name)) || '|' || coalesce(t.folio, '') || '|' || lower(coalesce(t.scheme, ''))`;
const CLIENT_KEY = `coalesce(t.investor_id::text, lower(t.investor_name))`;
const scope = (user, f, extra = {}) => { const p = []; return { p, w: where(user, { userId: f.userId, ...extra }, p) }; };
const yearBack = (d) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCFullYear(x.getUTCFullYear() - 1); return x.toISOString().slice(0, 10); };

async function totals(user, f, from, to) {
  const { p, w } = scope(user, f, { from, to });
  const { rows: [r] } = await db.query(
    `SELECT coalesce(sum(t.amount) FILTER (WHERE t.kind IN ${FRESH}), 0)::float AS fresh,
            coalesce(sum(t.amount) FILTER (WHERE t.kind = 'sip'), 0)::float AS sip,
            coalesce(sum(t.amount) FILTER (WHERE t.kind IN ('lumpsum','nfo')), 0)::float AS lumpsum,
            coalesce(sum(t.amount) FILTER (WHERE t.kind IN ${OUT}), 0)::float AS out,
            count(DISTINCT ${CLIENT_KEY}) FILTER (WHERE t.kind IN ${FRESH})::int AS investors,
            count(DISTINCT ${CLIENT_KEY}) FILTER (WHERE t.kind IN ${OUT})::int AS withdrawers
       ${FROM} WHERE ${w}`, p);
  return { ...r, net: r.fresh - r.out };
}

// Trends: this period against the same dates a year earlier; every month's money in, out and the share taken back
// out; the SIP book's monthly flow (new against stopped); which day of the month SIP money arrives; concentration.
async function trends(user, f) {
  const cov = await coverage();
  const from = f.from || cov.from; const to = f.to || cov.to;
  const lyFrom = yearBack(from); const lyTo = yearBack(to);
  const [now, ly] = await Promise.all([totals(user, f, from, to), lyFrom >= cov.from ? totals(user, f, lyFrom, lyTo) : null]);
  const all = scope(user, f);
  all.p.push(cov.to, STOP_GAP_DAYS);
  const END = `$${all.p.length - 1}`; const GAP = `$${all.p.length}`;
  const [months, sipFlow, days, conc] = await Promise.all([
    db.query(`SELECT to_char(date_trunc('month', t.txn_date), 'YYYY-MM') AS m,
                     coalesce(sum(t.amount) FILTER (WHERE t.kind IN ${FRESH}), 0)::float AS fresh,
                     coalesce(sum(t.amount) FILTER (WHERE t.kind IN ${OUT}), 0)::float AS out,
                     count(DISTINCT ${CLIENT_KEY}) FILTER (WHERE t.kind = 'sip')::int AS sip_clients
                ${FROM} WHERE ${scope(user, f).w} GROUP BY 1 ORDER BY 1`, scope(user, f).p),
    db.query(`WITH s AS (SELECT ${SIP_KEY} AS k, min(t.txn_date) AS first, max(t.txn_date) AS last,
                               (array_agg(t.amount ORDER BY t.txn_date))[1]::float AS a1, (array_agg(t.amount ORDER BY t.txn_date DESC))[1]::float AS a2
                          ${FROM} WHERE ${all.w} AND t.kind = 'sip' GROUP BY 1)
              SELECT m, coalesce(sum(new_n), 0)::int AS new_n, coalesce(sum(new_amt), 0)::float AS new_amt,
                     coalesce(sum(stop_n), 0)::int AS stop_n, coalesce(sum(stop_amt), 0)::float AS stop_amt
                FROM (SELECT to_char(date_trunc('month', first), 'YYYY-MM') AS m, 1 AS new_n, a1 AS new_amt, 0 AS stop_n, 0 AS stop_amt FROM s
                      UNION ALL
                      SELECT to_char(date_trunc('month', last), 'YYYY-MM'), 0, 0, 1, a2 FROM s WHERE last <= ${END}::date - ${GAP}::int) x
               GROUP BY m ORDER BY m`, all.p),
    (() => { const q = scope(user, f, { from, to }); return db.query(
      `SELECT extract(day FROM t.txn_date)::int AS d, count(*)::int AS n, sum(t.amount)::float AS amount
         ${FROM} WHERE ${q.w} AND t.kind = 'sip' GROUP BY 1 ORDER BY 1`, q.p); })(),
    (() => { const q = scope(user, f, { from, to }); return db.query(
      `WITH c AS (SELECT ${CLIENT_KEY} AS k, sum(t.amount) FILTER (WHERE t.kind IN ${FRESH}) AS fin,
                         sum(t.amount) FILTER (WHERE t.kind IN ${OUT}) AS fout ${FROM} WHERE ${q.w} GROUP BY 1),
            r AS (SELECT fin, NULL::numeric AS fout, percent_rank() OVER (ORDER BY fin DESC) AS pin, 1 AS pout FROM c WHERE fin > 0
                  UNION ALL
                  SELECT NULL, fout, 1, percent_rank() OVER (ORDER BY fout DESC) FROM c WHERE fout > 0)
       SELECT coalesce(sum(fin) FILTER (WHERE pin < 0.01) / nullif(sum(fin), 0), 0)::float AS in1,
              coalesce(sum(fin) FILTER (WHERE pin < 0.10) / nullif(sum(fin), 0), 0)::float AS in10,
              coalesce(sum(fout) FILTER (WHERE pout < 0.01 AND fout > 0) / nullif(sum(fout), 0), 0)::float AS out1,
              coalesce(sum(fout) FILTER (WHERE pout < 0.10 AND fout > 0) / nullif(sum(fout), 0), 0)::float AS out10,
              count(fin)::int AS investors, count(fout)::int AS withdrawers FROM r`, q.p); })(),
  ]);
  // The last month may be part-way through, so the SIP flow leaves out stops it can't know about yet.
  return {
    period: { from, to }, lastYear: ly ? { from: lyFrom, to: lyTo, ...ly } : null, now,
    months: months.rows.map((r) => ({ ...r, ratio: r.fresh ? (100 * r.out) / r.fresh : null })),
    sipFlow: sipFlow.rows.filter((r) => r.m > cov.from.slice(0, 7)), days: days.rows, concentration: conc.rows[0],
  };
}

// Fund categories and fund houses: fresh money in, taken out, and net; and where STP money went.
async function funds(user, f) {
  const q = scope(user, f, { from: f.from, to: f.to });
  const group = (expr) => db.query(
    `SELECT ${expr} AS name, coalesce(sum(t.amount) FILTER (WHERE t.kind IN ${FRESH}), 0)::float AS fresh,
            coalesce(sum(t.amount) FILTER (WHERE t.kind = 'sip'), 0)::float AS sip,
            coalesce(sum(t.amount) FILTER (WHERE t.kind IN ${OUT}), 0)::float AS out,
            coalesce(sum(t.amount) FILTER (WHERE t.kind IN ('stp_in','switch_in')), 0)::float AS moved_in,
            coalesce(sum(t.amount) FILTER (WHERE t.kind IN ('stp_out','switch_out')), 0)::float AS moved_out,
            count(DISTINCT ${CLIENT_KEY}) FILTER (WHERE t.kind IN ${FRESH})::int AS clients
       ${FROM} WHERE ${q.w} GROUP BY 1`, q.p);
  const [cats, amcs] = await Promise.all([group(CATEGORY_SQL('t.scheme')), group(AMC_SQL('t.scheme'))]);
  const shape = (rows) => rows.map((r) => ({ ...r, net: r.fresh - r.out, moved: r.moved_in - r.moved_out })).sort((a, b) => b.fresh - a.fresh);
  return { categories: shape(cats.rows), amcs: shape(amcs.rows) };
}

// SIP survival: of the SIPs that started in each month, how many were still paying 3, 6 and 12 months later; and,
// for SIPs that stopped, how many months they lasted. The first loaded month is left out (those SIPs may be older).
async function cohorts(user, f) {
  const cov = await coverage();
  const q = scope(user, f);
  q.p.push(cov.from, cov.to, STOP_GAP_DAYS);
  const [S, E, G] = [q.p.length - 2, q.p.length - 1, q.p.length].map((i) => `$${i}`);
  const months = (a, b) => `((extract(year FROM ${b}) - extract(year FROM ${a})) * 12 + extract(month FROM ${b}) - extract(month FROM ${a}))`;
  const { rows: cohortsRows } = await db.query(
    `WITH s AS (SELECT ${SIP_KEY} AS k, min(t.txn_date) AS first, max(t.txn_date) AS last ${FROM} WHERE ${q.w} AND t.kind = 'sip' GROUP BY 1),
          c AS (SELECT date_trunc('month', first)::date AS m, ${months('first', 'last')}::int AS lived,
                       (last > ${E}::date - ${G}::int) AS alive, ${months('first', `${E}::date`)}::int AS age
                  FROM s WHERE date_trunc('month', first) > date_trunc('month', ${S}::date))
     SELECT to_char(m, 'YYYY-MM') AS m, count(*)::int AS n, max(age)::int AS age,
            count(*) FILTER (WHERE lived >= 3 OR (alive AND age >= 3))::int AS m3,
            count(*) FILTER (WHERE lived >= 6 OR (alive AND age >= 6))::int AS m6,
            count(*) FILTER (WHERE lived >= 12 OR (alive AND age >= 12))::int AS m12,
            count(*) FILTER (WHERE alive)::int AS now
       FROM c GROUP BY m ORDER BY m`, q.p);
  const q2 = scope(user, f);
  q2.p.push(cov.to, STOP_GAP_DAYS, cov.from);
  const { rows: life } = await db.query(
    `WITH s AS (SELECT ${SIP_KEY} AS k, min(t.txn_date) AS first, max(t.txn_date) AS last ${FROM} WHERE ${q2.w} AND t.kind = 'sip' GROUP BY 1)
     SELECT CASE WHEN l <= 1 THEN '1 month' WHEN l <= 3 THEN '2–3 months' WHEN l <= 6 THEN '4–6 months'
                 WHEN l <= 12 THEN '7–12 months' ELSE 'Over a year' END AS bucket, min(l) AS o, count(*)::int AS n
       FROM (SELECT ${months('first', 'last')}::int + 1 AS l FROM s
              WHERE last <= $${q2.p.length - 2}::date - $${q2.p.length - 1}::int AND date_trunc('month', first) > date_trunc('month', $${q2.p.length}::date)) x
      GROUP BY 1 ORDER BY 2`, q2.p);
  return { cohorts: cohortsRows, lifetimes: life };
}

// Quick exits: money taken out of a fund the client had bought into (same folio) not long before; and the RM scorecard.
async function behaviour(user, f) {
  const cov = await coverage();
  const q = scope(user, f, { from: f.from, to: f.to });
  const all = scope(user, f);
  q.p.push(...all.p);
  const wAll = all.w.replace(/\$(\d+)/g, (_, n) => `$${Number(n) + q.p.length - all.p.length}`);
  const [exits, rms] = await Promise.all([
    db.query(
      `WITH b AS (SELECT ${CLIENT_KEY} AS c, coalesce(t.folio, '') AS folio, lower(t.scheme) AS s, min(t.txn_date) AS first, max(t.txn_date) AS last_buy
                    ${FROM} WHERE ${wAll} AND t.kind IN ('sip','lumpsum','nfo','stp_in','switch_in') GROUP BY 1, 2, 3),
            r AS (SELECT t.amount, t.txn_date, b.first, ${CLIENT_KEY} AS c ${FROM}
                    LEFT JOIN b ON b.c = ${CLIENT_KEY} AND b.folio = coalesce(t.folio, '') AND b.s = lower(t.scheme)
                   WHERE ${q.w} AND t.kind IN ${OUT})
       SELECT CASE WHEN first IS NULL OR date_trunc('month', first) = date_trunc('month', $${q.p.length + 1}::date) THEN 'Before loaded data'
                   WHEN txn_date - first < 90 THEN 'Within 3 months' WHEN txn_date - first < 365 THEN '3–12 months'
                   ELSE 'Over a year' END AS bucket,
              count(*)::int AS n, sum(amount)::float AS amount, count(DISTINCT c)::int AS clients
         FROM r GROUP BY 1`, [...q.p, cov.from]),
    db.query(
      `SELECT o.id, coalesce(o.full_name, 'Not mapped to an RM') AS rm,
              coalesce(sum(t.amount) FILTER (WHERE t.kind IN ${FRESH}), 0)::float AS fresh,
              coalesce(sum(t.amount) FILTER (WHERE t.kind = 'sip'), 0)::float AS sip,
              coalesce(sum(t.amount) FILTER (WHERE t.kind IN ${OUT}), 0)::float AS out,
              count(DISTINCT ${CLIENT_KEY}) FILTER (WHERE t.kind IN ${FRESH})::int AS investors,
              count(DISTINCT ${CLIENT_KEY}) FILTER (WHERE t.kind IN ${OUT})::int AS withdrawers
         ${FROM} WHERE ${q.w} GROUP BY o.id, o.full_name`, q.p.slice(0, q.p.length - all.p.length)),
  ]);
  const order = ['Within 3 months', '3–12 months', 'Over a year', 'Before loaded data'];
  return {
    exits: order.map((b) => exits.rows.find((r) => r.bucket === b) || { bucket: b, n: 0, amount: 0, clients: 0 }),
    rms: rms.rows.map((r) => ({ ...r, net: r.fresh - r.out, kept: r.fresh ? 100 * (1 - r.out / r.fresh) : null }))
      .sort((a, b) => b.net - a.net),
  };
}

module.exports = { trends, funds, cohorts, behaviour };
