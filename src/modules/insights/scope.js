'use strict';
// Shared by the insight modules: the latest committed NJ report, and which owners a caller may look at.
const db = require('../../db/pool');
const { scopeOf, canViewRm } = require('../../middleware/rbac');
const { forbidden } = require('../../lib/errors');

async function latestBatch() {
  const { rows: [b] } = await db.query(
    `SELECT id, as_on_date, fy FROM import_batches WHERE status = 'committed' ORDER BY as_on_date DESC, committed_at DESC LIMIT 1`);
  return b || null;
}

// Which owners the caller may look at. userId narrows to one RM; null means "my whole scope".
function ownerScope(user, userId, params) {
  const scope = scopeOf(user);
  if (userId && userId !== user.id) {
    if (scope === 'own' && !canViewRm(user, userId)) throw forbidden('You can only see your own book');
    params.push(userId);
    const f = `i.owner_user_id = $${params.length}`;
    if (scope === 'branch') { params.push(user.branch_id); return `${f} AND i.branch_id = $${params.length}`; }
    return f;
  }
  if (scope === 'own' || userId === user.id) { params.push(user.id); return `i.owner_user_id = $${params.length}`; }
  if (scope === 'branch') { params.push(user.branch_id); return `i.branch_id = $${params.length}`; }
  return 'TRUE';
}

// The latest two committed reports (newest first) — for report-to-report comparisons.
async function lastTwoBatches() {
  const { rows } = await db.query(
    `SELECT id, as_on_date, fy FROM import_batches WHERE status = 'committed' ORDER BY as_on_date DESC, committed_at DESC LIMIT 2`);
  return rows;
}

// PMS held via NJ (total AUM above MF AUM) or recorded by the RM as a holding.
const pmsHolding = (alias) => `(SELECT coalesce(sum(coalesce(x.current_value, x.invested)), 0) FROM holdings x
  WHERE x.investor_id = ${alias}.id AND x.product_code = 'pms' AND x.status = 'active' AND x.deleted_at IS NULL)`;
const hasPms = (alias) => `(${alias}.total_aum > ${alias}.mf_aum + 1 OR ${pmsHolding(alias)} > 0)`;
const pmsAum = (alias) => `(greatest(${alias}.total_aum - ${alias}.mf_aum, 0) + ${pmsHolding(alias)})`;

module.exports = { latestBatch, lastTwoBatches, ownerScope, hasPms, pmsAum };
