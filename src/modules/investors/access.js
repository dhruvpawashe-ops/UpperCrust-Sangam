'use strict';
// Single place that decides whether a user may see / act on a given investor.
const db = require('../../db/pool');
const { scopeOf } = require('../../middleware/rbac');
const { notFound } = require('../../lib/errors');

async function assertInvestorAccess(user, investorId, c = db) {
  const { rows } = await c.query('SELECT id, owner_user_id, branch_id, name FROM investors WHERE id = $1', [investorId]);
  const inv = rows[0];
  // Same 404 for "missing" and "not yours" so ids can't be probed.
  if (!inv) throw notFound('Investor not found');
  const scope = scopeOf(user);
  if (scope === 'all') return inv;
  if (scope === 'branch' && user.branch_id && inv.branch_id === user.branch_id) return inv;
  if (scope === 'own' && inv.owner_user_id === user.id) return inv;
  throw notFound('Investor not found');
}

module.exports = { assertInvestorAccess };
