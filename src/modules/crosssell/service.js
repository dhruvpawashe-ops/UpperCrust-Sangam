'use strict';
// Cross-sell: which clients do not have which products, from quarterly review answers.
const db = require('../../db/pool');
const { scopeFilter } = require('../../middleware/rbac');
const { badRequest } = require('../../lib/errors');

function base(user, f, params) {
  const w = ['i.in_latest_feed', 'i.total_aum > 0',
    scopeFilter(user, params, { ownerCol: 'i.owner_user_id', branchCol: 'i.branch_id' })];
  if (f.ownerId) { params.push(f.ownerId); w.push(`i.owner_user_id = $${params.length}`); }
  if (f.tier) { params.push(f.tier); w.push(`i.tier = $${params.length}`); }
  return w.join(' AND ');
}

async function summary(user, f) {
  const params = [];
  const where = base(user, f, params);
  const { rows: [tot] } = await db.query(
    `SELECT count(*)::int AS clients,
            count(*) FILTER (WHERE EXISTS (SELECT 1 FROM investor_products ip WHERE ip.investor_id = i.id))::int AS profiled
       FROM investors i WHERE ${where}`, params);
  const { rows } = await db.query(
    `WITH book AS (SELECT i.id, i.total_aum FROM investors i WHERE ${where}),
          ans AS (SELECT ip.*, b.total_aum FROM investor_products ip JOIN book b ON b.id = ip.investor_id)
     SELECT p.code, p.name, p.category,
            count(a.investor_id) FILTER (WHERE a.holds)::int AS holds,
            count(a.investor_id) FILTER (WHERE NOT a.holds)::int AS missing,
            count(a.investor_id) FILTER (WHERE NOT a.holds AND a.interested)::int AS interested,
            coalesce(sum(a.total_aum) FILTER (WHERE NOT a.holds), 0) AS missing_aum
       FROM products p LEFT JOIN ans a ON a.product_code = p.code
      WHERE p.is_active GROUP BY p.code ORDER BY p.sort`, params);
  for (const r of rows) {
    r.unknown = tot.clients - r.holds - r.missing;
    r.penetration = tot.profiled ? Math.round((100 * r.holds) / tot.profiled) : null;
  }
  return { ...tot, products: rows };
}

const STATUS_SQL = {
  missing: 'ip.holds IS FALSE',
  interested: 'ip.holds IS FALSE AND ip.interested',
  unknown: 'ip.investor_id IS NULL',
  holds: 'ip.holds IS TRUE',
};

async function list(user, f, { limit, offset }) {
  if (!STATUS_SQL[f.status]) throw badRequest('Unknown status');
  const params = [f.product];
  const where = `${base(user, f, params)} AND ${STATUS_SQL[f.status]}`;
  const from = `FROM investors i LEFT JOIN investor_products ip ON ip.investor_id = i.id AND ip.product_code = $1
    LEFT JOIN users u ON u.id = i.owner_user_id LEFT JOIN households h ON h.id = i.household_id`;
  const { rows: [agg] } = await db.query(`SELECT count(*)::int AS total, coalesce(sum(i.total_aum),0) AS aum ${from} WHERE ${where}`, params);
  params.push(limit, offset);
  const { rows } = await db.query(
    `SELECT i.id, i.name, h.name AS household, i.tier, i.total_aum, i.live_sip, u.full_name AS rm_name,
            ip.interested, ip.as_of, i.last_review_at
       ${from} WHERE ${where} ORDER BY ip.interested DESC NULLS LAST, i.total_aum DESC, i.id
      LIMIT $${params.length - 1} OFFSET $${params.length}`, params);
  return { ...agg, rows };
}

const csvCell = (v) => {
  const s = v === null || v === undefined ? '' : String(v);
  // Neutralise spreadsheet formula injection and quote everything.
  return `"${(/^[=+\-@]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`;
};

async function exportCsv(user, f) {
  const r = await list(user, f, { limit: 20000, offset: 0 });
  const head = ['Investor', 'Family', 'Tier', 'Total AUM', 'Live SIP', 'RM', 'Interested', 'Answer as of', 'Last review'];
  const lines = r.rows.map((x) => [x.name, x.household, x.tier, x.total_aum, x.live_sip, x.rm_name,
    x.interested ? 'Yes' : '', x.as_of || '', x.last_review_at ? String(x.last_review_at).slice(0, 10) : ''].map(csvCell).join(','));
  return { csv: [head.map(csvCell).join(','), ...lines].join('\r\n'), count: r.rows.length };
}

module.exports = { summary, list, exportCsv };
