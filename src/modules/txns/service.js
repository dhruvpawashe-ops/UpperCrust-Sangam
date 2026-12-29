'use strict';
// Transactions page: STP, SWP, redemptions and switches from NJ's Processed Transaction Detail report.
// Scoped like the rest of Sangam: an RM sees their own clients, a branch manager the branch, leaders everyone.
// A transaction counts under the client's current RM; one we could not place counts under the RM its NJ code maps to.
const db = require('../../db/pool');
const { ownerScope } = require('../insights/scope');
const { KINDS, OUTFLOW } = require('./kinds');

const FROM = `FROM mf_txns t LEFT JOIN investors i ON i.id = t.investor_id
  LEFT JOIN users o ON o.id = coalesce(i.owner_user_id, t.owner_user_id)`;
// ownerScope speaks of i.owner_user_id / i.branch_id; here the owner is the client's RM or, failing that, the NJ code's.
const scoped = (user, userId, params) => ownerScope(user, userId, params)
  .replace(/i\.owner_user_id/g, 'o.id').replace(/i\.branch_id/g, 'o.branch_id');

function where(user, f, params) {
  const w = [scoped(user, f.userId || null, params)];
  if (f.from) { params.push(f.from); w.push(`t.txn_date >= $${params.length}`); }
  if (f.to) { params.push(f.to); w.push(`t.txn_date <= $${params.length}`); }
  if (f.kind) { params.push(f.kind.split(',')); w.push(`t.kind = ANY($${params.length})`); }
  if (f.q) {
    params.push(`%${f.q.toLowerCase()}%`);
    w.push(`(lower(t.investor_name) LIKE $${params.length} OR lower(coalesce(t.scheme, '')) LIKE $${params.length} OR lower(coalesce(t.folio, '')) LIKE $${params.length})`);
  }
  return w.join(' AND ');
}

// What is loaded: the dates covered and whether the redemption side has ever been loaded.
async function coverage() {
  const { rows: [r] } = await db.query(
    `SELECT min(txn_date) AS from, max(txn_date) AS to, bool_or(direction = 'out') AS has_out, count(*)::int AS n FROM mf_txns`);
  return r;
}

async function summary(user, f) {
  const params = [];
  const w = where(user, { ...f, kind: undefined }, params);
  const [kinds, months, rms, cov] = await Promise.all([
    db.query(`SELECT t.kind, count(*)::int AS n, sum(t.amount)::float AS amount, count(DISTINCT coalesce(t.investor_id::text, t.investor_name))::int AS clients
                ${FROM} WHERE ${w} GROUP BY 1`, params),
    db.query(`SELECT to_char(date_trunc('month', t.txn_date), 'YYYY-MM') AS m, t.kind, sum(t.amount)::float AS amount
                ${FROM} WHERE ${w} AND t.kind = ANY($${params.length + 1}) GROUP BY 1, 2 ORDER BY 1`,
      [...params, ['redemption', 'swp', 'stp_out', 'stp_in', 'switch_out']]),
    db.query(`SELECT o.id, coalesce(o.full_name, 'Not mapped to an RM') AS rm,
                     coalesce(sum(t.amount) FILTER (WHERE t.kind = 'redemption'), 0)::float AS redemption,
                     coalesce(sum(t.amount) FILTER (WHERE t.kind = 'swp'), 0)::float AS swp,
                     coalesce(sum(t.amount) FILTER (WHERE t.kind = 'stp_out'), 0)::float AS stp_out,
                     coalesce(sum(t.amount) FILTER (WHERE t.kind = 'stp_in'), 0)::float AS stp_in,
                     coalesce(sum(t.amount) FILTER (WHERE t.kind = 'switch_out'), 0)::float AS switch_out,
                     coalesce(sum(t.amount) FILTER (WHERE t.kind = 'switch_in'), 0)::float AS switch_in,
                     coalesce(sum(t.amount) FILTER (WHERE t.direction = 'in' AND t.kind NOT IN ('stp_in','switch_in')), 0)::float AS fresh_in,
                     count(DISTINCT t.investor_id) FILTER (WHERE t.kind IN ('redemption','swp'))::int AS clients_out
                ${FROM} WHERE ${w} GROUP BY o.id, o.full_name
               ORDER BY coalesce(sum(t.amount) FILTER (WHERE t.kind IN ('redemption','swp')), 0) DESC`, params),
    coverage(),
  ]);
  const by = Object.fromEntries(kinds.rows.map((r) => [r.kind, r]));
  const get = (k) => by[k] || { kind: k, n: 0, amount: 0, clients: 0 };
  const out = OUTFLOW.reduce((a, k) => a + get(k).amount, 0) - get('stp_out').amount - get('switch_out').amount;
  const fresh = ['sip', 'lumpsum', 'nfo'].reduce((a, k) => a + get(k).amount, 0);
  return {
    coverage: cov,
    kinds: Object.keys(KINDS).map((k) => ({ ...get(k), label: KINDS[k].label, direction: KINDS[k].dir })).filter((k) => k.n > 0),
    totals: { fresh, withdrawn: out, net: fresh - out },
    months: months.rows, byRm: rms.rows,
  };
}

const PAGE = 100;
async function list(user, f) {
  const params = [];
  const w = where(user, f, params);
  const { rows: [agg] } = await db.query(`SELECT count(*)::int AS total, coalesce(sum(t.amount), 0)::float AS amount ${FROM} WHERE ${w}`, params);
  params.push(PAGE, ((f.page || 1) - 1) * PAGE);
  const { rows } = await db.query(
    `SELECT t.id, t.txn_date, t.kind, t.trxn_type, t.investor_name, t.investor_id, i.name AS client, t.folio, t.scheme,
            t.units::float AS units, t.nav::float AS nav, t.amount::float AS amount, t.exit_load::float AS exit_load, t.tds::float AS tds,
            o.full_name AS rm
       ${FROM} WHERE ${w} ORDER BY t.txn_date DESC, t.amount DESC, t.id LIMIT $${params.length - 1} OFFSET $${params.length}`, params);
  return { ...agg, page: f.page || 1, pageSize: PAGE, rows: rows.map((r) => ({ ...r, label: KINDS[r.kind]?.label || r.kind })) };
}

const EXPORT_MAX = 50000;
async function exportRows(user, f) {
  const params = [];
  const w = where(user, f, params);
  params.push(EXPORT_MAX);
  const { rows } = await db.query(
    `SELECT t.txn_date, t.kind, t.trxn_type, coalesce(i.name, t.investor_name) AS client, h.name AS family, o.full_name AS rm, t.folio, t.scheme,
            t.nav::float AS nav, t.units::float AS units, t.amount::float AS amount, t.exit_load::float AS exit_load, t.tds::float AS tds
       ${FROM} LEFT JOIN households h ON h.id = i.household_id
      WHERE ${w} ORDER BY t.txn_date DESC, t.amount DESC LIMIT $${params.length}`, params);
  return {
    columns: ['Date', 'Kind', 'NJ type', 'Client', 'Family', 'RM', 'Folio', 'Scheme', 'NAV', 'Units', 'Amount', 'Exit load', 'TDS'],
    rows: rows.map((r) => [r.txn_date, KINDS[r.kind]?.label || r.kind, r.trxn_type, r.client, r.family, r.rm, r.folio, r.scheme,
      r.nav, r.units, r.amount, r.exit_load, r.tds]),
  };
}

module.exports = { summary, list, exportRows, where, coverage, FROM };
