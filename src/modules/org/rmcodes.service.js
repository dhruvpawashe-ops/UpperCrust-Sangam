'use strict';
const db = require('../../db/pool');
const { audit } = require('../../lib/audit');
const { notFound } = require('../../lib/errors');

async function list() {
  const { rows } = await db.query(
    `SELECT r.code, r.display_code, r.user_id, r.is_house, r.auto_linked, u.full_name AS user_name,
            count(i.id)::int AS investors, coalesce(sum(i.total_aum),0) AS aum
       FROM rm_codes r
       LEFT JOIN users u ON u.id = r.user_id
       LEFT JOIN investors i ON i.rm_code = r.code AND i.in_latest_feed
      GROUP BY r.code, u.full_name ORDER BY (r.user_id IS NULL AND NOT r.is_house) DESC, aum DESC`);
  return rows;
}

// Maps an NJ code to a user and moves ownership of every investor / open opportunity under it.
async function assign(code, userId, ctx) {
  return db.tx(async (c) => {
    const { rows } = await c.query('SELECT * FROM rm_codes WHERE code = $1 FOR UPDATE', [code]);
    if (!rows[0]) throw notFound('RM code not found');
    let branchId = null;
    if (userId) {
      const u = await c.query('SELECT id, branch_id FROM users WHERE id = $1 AND is_active', [userId]);
      if (!u.rows[0]) throw notFound('User not found or inactive');
      branchId = u.rows[0].branch_id;
    }
    await c.query('UPDATE rm_codes SET user_id = $2, is_house = ($2::uuid IS NULL), auto_linked = false, updated_at = now() WHERE code = $1', [code, userId]);
    const inv = await c.query(
      'UPDATE investors SET owner_user_id = $2, branch_id = $3, updated_at = now() WHERE rm_code = $1 AND owner_override IS NULL RETURNING id',
      [code, userId, branchId]);
    await c.query(
      `UPDATE opportunities SET owner_user_id = $2, updated_at = now()
        WHERE status IN ('open','in_progress') AND investor_id IN (SELECT id FROM investors WHERE rm_code = $1 AND owner_override IS NULL)`,
      [code, userId]);
    await c.query(
      `UPDATE tickets SET rm_user_id = $2 WHERE status NOT IN ('closed','cancelled')
         AND investor_id IN (SELECT id FROM investors WHERE rm_code = $1)`, [code, userId]);
    await audit(c, { ...ctx, action: 'assign_rm_code', entity: 'rm_code', entityId: code,
      before: { user_id: rows[0].user_id }, after: { user_id: userId, investors_moved: inv.rowCount } });
    return { code, userId, investorsMoved: inv.rowCount };
  });
}

async function autoLinkAll(ctx) {
  return db.tx(async (c) => {
    const r = await require('./rmlink').autoLink(c);
    await audit(c, { ...ctx, action: 'auto_link_rm_codes', entity: 'rm_code', after: r });
    return r;
  });
}

module.exports = { list, assign, autoLinkAll };
