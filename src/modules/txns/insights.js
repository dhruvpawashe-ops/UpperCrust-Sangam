'use strict';
// Deeper look at the money: where fresh money came from, how the SIP book moved (new, stopped, stepped up),
// new versus existing clients, which funds money went into and left, and the biggest movers.
// Built only from loaded NJ transactions, scoped like the rest of the page. "New" means first seen in loaded data,
// so it needs history before the period: the answer says how much history there is.
const db = require('../../db/pool');
const { where, FROM } = require('./service');

const IN_SOURCES = ['sip', 'lumpsum', 'nfo', 'stp_in', 'switch_in', 'transfer_in', 'div_reinvest'];
const STOP_GAP_DAYS = 40;          // a monthly SIP with no instalment for this long is treated as stopped
const SIP_KEY = `coalesce(t.investor_id::text, lower(t.investor_name)) || '|' || coalesce(t.folio, '') || '|' || lower(coalesce(t.scheme, ''))`;
const CLIENT_KEY = `coalesce(t.investor_id::text, lower(t.investor_name))`;

// The period's filter, and the same filter without dates (for "first ever" and "last ever" questions).
function filters(user, f) {
  const p = []; const w = where(user, f, p);
  const pa = []; const wa = where(user, { userId: f.userId }, pa);
  return { p, w, pa, wa };
}

async function moneyIn(user, f) {
  const { p, w } = filters(user, f);
  const [src, months, people] = await Promise.all([
    db.query(`SELECT t.kind, count(*)::int AS n, sum(t.amount)::float AS amount,
                     count(DISTINCT ${CLIENT_KEY})::int AS clients
                ${FROM} WHERE ${w} AND t.direction = 'in' GROUP BY 1`, p),
    db.query(`SELECT to_char(date_trunc('month', t.txn_date), 'YYYY-MM') AS m,
                     coalesce(sum(t.amount) FILTER (WHERE t.kind = 'sip'), 0)::float AS sip,
                     coalesce(sum(t.amount) FILTER (WHERE t.kind IN ('lumpsum','nfo')), 0)::float AS lumpsum,
                     coalesce(sum(t.amount) FILTER (WHERE t.kind IN ('redemption','swp','dividend','transfer_out','other_out')), 0)::float AS out
                ${FROM} WHERE ${w} GROUP BY 1 ORDER BY 1`, p),
    db.query(`SELECT count(DISTINCT ${CLIENT_KEY})::int AS n ${FROM} WHERE ${w} AND t.kind IN ('sip','lumpsum','nfo')`, p),
  ]);
  const by = Object.fromEntries(src.rows.map((r) => [r.kind, r]));
  return {
    freshClients: people.rows[0].n,
    sources: IN_SOURCES.map((k) => by[k] || { kind: k, n: 0, amount: 0, clients: 0 }).filter((x) => x.n),
    months: months.rows.map((r) => ({ ...r, net: r.sip + r.lumpsum - r.out })),
  };
}

// The SIP book: each SIP is one client + folio + fund. New = its first instalment in loaded data falls in the period;
// stopped = its last instalment is in the period and nothing for STOP_GAP_DAYS after, up to the end of loaded data.
async function sipBook(user, f, cov) {
  const { pa, wa } = filters(user, f);
  const from = f.from || cov.from; const to = f.to || cov.to;
  pa.push(from, to, cov.to, STOP_GAP_DAYS);
  const [F, T, END, GAP] = [pa.length - 3, pa.length - 2, pa.length - 1, pa.length].map((i) => `$${i}`);
  const { rows: [r] } = await db.query(
    `WITH s AS (
       SELECT ${SIP_KEY} AS k, min(t.txn_date) AS first, max(t.txn_date) AS last,
              (array_agg(t.amount ORDER BY t.txn_date))[1]::float AS first_amt,
              (array_agg(t.amount ORDER BY t.txn_date DESC))[1]::float AS last_amt,
              count(*) FILTER (WHERE t.txn_date BETWEEN ${F} AND ${T})::int AS in_period,
              max(t.amount) FILTER (WHERE t.txn_date < ${F})::float AS before_amt,
              max(t.amount) FILTER (WHERE t.txn_date BETWEEN ${F} AND ${T})::float AS period_amt,
              ${CLIENT_KEY} AS client
         ${FROM} WHERE ${wa} AND t.kind = 'sip' GROUP BY 1, ${CLIENT_KEY})
     SELECT count(*) FILTER (WHERE first BETWEEN ${F} AND ${T})::int AS new_n,
            coalesce(sum(first_amt) FILTER (WHERE first BETWEEN ${F} AND ${T}), 0)::float AS new_amt,
            count(DISTINCT client) FILTER (WHERE first BETWEEN ${F} AND ${T})::int AS new_clients,
            count(*) FILTER (WHERE in_period > 0 AND first < ${F})::int AS running_n,
            count(*) FILTER (WHERE last BETWEEN ${F} AND ${T} AND last <= ${END}::date - ${GAP}::int)::int AS stopped_n,
            coalesce(sum(last_amt) FILTER (WHERE last BETWEEN ${F} AND ${T} AND last <= ${END}::date - ${GAP}::int), 0)::float AS stopped_amt,
            count(*) FILTER (WHERE before_amt IS NOT NULL AND period_amt > before_amt * 1.05)::int AS stepped_n,
            coalesce(sum(period_amt - before_amt) FILTER (WHERE before_amt IS NOT NULL AND period_amt > before_amt * 1.05), 0)::float AS stepped_amt,
            count(*) FILTER (WHERE in_period > 0)::int AS active_n
       FROM s`, pa);
  // New SIPs month by month, for the chart.
  const { pa: pb, wa: wb } = filters(user, f);
  pb.push(from, to);
  const { rows: months } = await db.query(
    `WITH s AS (SELECT ${SIP_KEY} AS k, min(t.txn_date) AS first, (array_agg(t.amount ORDER BY t.txn_date))[1]::float AS amt
                  ${FROM} WHERE ${wb} AND t.kind = 'sip' GROUP BY 1)
     SELECT to_char(date_trunc('month', first), 'YYYY-MM') AS m, count(*)::int AS n, sum(amt)::float AS amount
       FROM s WHERE first BETWEEN $${pb.length - 1} AND $${pb.length} GROUP BY 1 ORDER BY 1`, pb);
  // "New" can only be told once there is history before the period.
  const history = Math.round((new Date(`${from}T00:00:00Z`) - new Date(`${cov.from}T00:00:00Z`)) / 864e5);
  return { ...r, months, historyDays: history, reliable: history >= 35 };
}

// Clients: whose money came in for the first time in the period (in loaded data), and who took the most out.
async function clients(user, f, cov) {
  const from = f.from || cov.from;
  const { pa, wa } = filters(user, f);
  pa.push(from, f.to || cov.to);
  const F = `$${pa.length - 1}`; const T = `$${pa.length}`;
  const { rows: [c] } = await db.query(
    `WITH c AS (SELECT ${CLIENT_KEY} AS k, min(t.txn_date) FILTER (WHERE t.direction = 'in') AS first_in,
                       coalesce(sum(t.amount) FILTER (WHERE t.txn_date BETWEEN ${F} AND ${T} AND t.kind IN ('sip','lumpsum','nfo')), 0)::float AS fresh
                  ${FROM} WHERE ${wa} GROUP BY 1)
     SELECT count(*) FILTER (WHERE first_in BETWEEN ${F} AND ${T})::int AS new_n,
            coalesce(sum(fresh) FILTER (WHERE first_in BETWEEN ${F} AND ${T}), 0)::float AS new_amt,
            count(*) FILTER (WHERE first_in < ${F} AND fresh > 0)::int AS existing_n,
            coalesce(sum(fresh) FILTER (WHERE first_in < ${F}), 0)::float AS existing_amt
       FROM c`, pa);
  const { p, w } = filters(user, f);
  const top = (kinds, n = 10) => db.query(
    `SELECT t.investor_id, coalesce(i.name, t.investor_name) AS client, o.full_name AS rm, count(*)::int AS n, sum(t.amount)::float AS amount,
            string_agg(DISTINCT t.scheme, ', ') AS schemes
       ${FROM} WHERE ${w} AND t.kind = ANY($${p.length + 1}) GROUP BY 1, 2, 3 ORDER BY amount DESC LIMIT ${n}`, [...p, kinds]);
  const [out, lump] = await Promise.all([top(['redemption', 'swp']), top(['lumpsum', 'nfo'])]);
  return { ...c, topOut: out.rows, topLumpsum: lump.rows };
}

// Funds: where fresh money went and where withdrawals came from, and the size of tickets.
async function funds(user, f) {
  const { p, w } = filters(user, f);
  const [into, outOf, sizes] = await Promise.all([
    db.query(`SELECT t.scheme, sum(t.amount)::float AS amount, count(DISTINCT ${CLIENT_KEY})::int AS clients,
                     coalesce(sum(t.amount) FILTER (WHERE t.kind = 'sip'), 0)::float AS sip
                ${FROM} WHERE ${w} AND t.kind IN ('sip','lumpsum','nfo') GROUP BY 1 ORDER BY 2 DESC LIMIT 10`, p),
    db.query(`SELECT t.scheme, sum(t.amount)::float AS amount, count(DISTINCT ${CLIENT_KEY})::int AS clients
                ${FROM} WHERE ${w} AND t.kind IN ('redemption','swp') GROUP BY 1 ORDER BY 2 DESC LIMIT 10`, p),
    db.query(`SELECT t.kind, count(*)::int AS n, avg(t.amount)::float AS avg,
                     percentile_cont(0.5) WITHIN GROUP (ORDER BY t.amount)::float AS median,
                     count(*) FILTER (WHERE t.amount >= 500000)::int AS big
                ${FROM} WHERE ${w} AND t.kind IN ('sip','lumpsum','redemption') GROUP BY 1`, p),
  ]);
  return { into: into.rows, outOf: outOf.rows, sizes: Object.fromEntries(sizes.rows.map((r) => [r.kind, r])) };
}

async function insights(user, f) {
  const cov = await require('./service').coverage();
  if (!cov?.n) return { empty: true };
  const [money, sips, people, fundsOut] = await Promise.all([moneyIn(user, f), sipBook(user, f, cov), clients(user, f, cov), funds(user, f)]);
  return { coverage: cov, money, sips, clients: people, funds: fundsOut };
}

module.exports = { insights, STOP_GAP_DAYS };
