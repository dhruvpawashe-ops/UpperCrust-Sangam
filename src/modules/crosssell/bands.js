'use strict';
// Cross-sell by client size: for each product, what share of profiled clients in each AUM band hold it. Shows where
// the big gaps are — say, ₹25 L+ clients with no health cover.
const db = require('../../db/pool');
const { scopeFilter } = require('../../middleware/rbac');

const L = 1e5;
const BANDS = [['Under ₹5 L', 0, 5 * L], ['₹5–25 L', 5 * L, 25 * L], ['₹25 L–1 Cr', 25 * L, 100 * L], ['₹1 Cr+', 100 * L, 1e15]];
const band = `CASE ${BANDS.map(([n, lo, hi]) => `WHEN i.total_aum >= ${lo} AND i.total_aum < ${hi} THEN '${n}'`).join(' ')} END`;

async function bands(user) {
  const params = [];
  const scope = scopeFilter(user, params, { ownerCol: 'i.owner_user_id', branchCol: 'i.branch_id' });
  const { rows } = await db.query(
    `SELECT p.code, p.name, ${band} AS band, count(*)::int AS profiled, count(*) FILTER (WHERE ip.holds)::int AS holds,
            count(*) FILTER (WHERE NOT ip.holds)::int AS missing, coalesce(sum(i.total_aum) FILTER (WHERE NOT ip.holds), 0)::float AS missing_aum
       FROM investor_products ip JOIN investors i ON i.id = ip.investor_id JOIN products p ON p.code = ip.product_code
      WHERE i.in_latest_feed AND i.total_aum > 0 AND p.is_active AND ${scope}
      GROUP BY p.code, p.name, p.sort, 3 ORDER BY p.sort`, params);
  const products = [...new Map(rows.map((r) => [r.code, r.name])).entries()].map(([code, name]) => ({ code, name }));
  return { bands: BANDS.map((b) => b[0]), products,
    cells: rows.map((r) => ({ ...r, pct: r.profiled ? (100 * r.holds) / r.profiled : null })) };
}

module.exports = { bands };
