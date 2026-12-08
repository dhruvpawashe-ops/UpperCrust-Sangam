'use strict';
// Holdings outside the NJ mutual fund feed — FDs, PMS, insurance, bonds and more — entered by the RM.
// Adding one also records that the client holds that product, so cross-sell stays in step.
const db = require('../../db/pool');
const crypto = require('../../lib/crypto');
const { audit } = require('../../lib/audit');
const { notFound, badRequest } = require('../../lib/errors');
const { todayIST, addDays } = require('../../lib/dates');
const { scopeFilter } = require('../../middleware/rbac');
const { assertInvestorAccess } = require('../investors/access');
const { dueWithinDays } = require('../../config/holdings');

const COLS = { productCode: 'product_code', provider: 'provider', plan: 'plan', invested: 'invested', currentValue: 'current_value',
  valueAsOf: 'value_as_of', sumAssured: 'sum_assured', premium: 'premium', premiumFreq: 'premium_freq', rate: 'rate',
  startDate: 'start_date', maturityDate: 'maturity_date', renewalDate: 'renewal_date', throughUs: 'through_us', status: 'status', notes: 'notes' };

const SELECT = `SELECT h.*, p.name AS product, p.category FROM holdings h JOIN products p ON p.code = h.product_code`;

function shape(h) {
  const { reference_enc: enc, ...rest } = h;
  return { ...rest, reference: enc ? crypto.decrypt(enc) : null };
}

async function forInvestors(ids) {
  if (!ids.length) return [];
  const { rows } = await db.query(
    `${SELECT} WHERE h.investor_id = ANY($1) AND h.deleted_at IS NULL ORDER BY h.status = 'active' DESC, p.sort, h.created_at`, [ids]);
  return rows.map(shape);
}

async function markHeld(c, investorId, productCode, userId) {
  await c.query(
    `INSERT INTO investor_products (investor_id, product_code, holds, interested, as_of, updated_by)
     VALUES ($1, $2, true, false, $3, $4)
     ON CONFLICT (investor_id, product_code) DO UPDATE SET holds = true, interested = false, as_of = EXCLUDED.as_of,
            updated_by = EXCLUDED.updated_by, updated_at = now()`, [investorId, productCode, todayIST(), userId]);
}

async function load(user, id) {
  const { rows: [h] } = await db.query('SELECT * FROM holdings WHERE id = $1 AND deleted_at IS NULL', [id]);
  if (!h) throw notFound('Holding not found');
  await assertInvestorAccess(user, h.investor_id);
  return h;
}

async function create(user, investorId, d, ctx) {
  await assertInvestorAccess(user, investorId);
  const cols = ['investor_id', 'created_by', 'updated_by']; const vals = [investorId, user.id, user.id];
  for (const [k, col] of Object.entries(COLS)) if (d[k] !== undefined) { cols.push(col); vals.push(d[k]); }
  if (d.reference) { cols.push('reference_enc', 'reference_last4'); vals.push(crypto.encrypt(d.reference), d.reference.slice(-4)); }
  return db.tx(async (c) => {
    const { rows: [h] } = await c.query(
      `INSERT INTO holdings (${cols.join(', ')}) VALUES (${cols.map((_, k) => `$${k + 1}`).join(', ')}) RETURNING id`, vals);
    if ((d.status || 'active') === 'active') await markHeld(c, investorId, d.productCode, user.id);
    await audit(c, { ...ctx, action: 'create', entity: 'holding', entityId: h.id, after: { productCode: d.productCode, investorId } });
    return h.id;
  });
}

async function update(user, id, d, ctx) {
  const h = await load(user, id);
  const sets = []; const params = [id];
  const add = (col, v) => { params.push(v); sets.push(`${col} = $${params.length}`); };
  for (const [k, col] of Object.entries(COLS)) if (d[k] !== undefined) add(col, d[k]);
  if (d.reference !== undefined) { add('reference_enc', d.reference ? crypto.encrypt(d.reference) : null); add('reference_last4', d.reference ? d.reference.slice(-4) : null); }
  if (!sets.length) return h.investor_id;
  add('updated_by', user.id);
  await db.query(`UPDATE holdings SET ${sets.join(', ')}, updated_at = now() WHERE id = $1`, params);
  if ((d.status || h.status) === 'active') await markHeld(db, h.investor_id, d.productCode || h.product_code, user.id);
  await audit(db, { ...ctx, action: 'update', entity: 'holding', entityId: id, after: { ...d, reference: d.reference !== undefined ? '[changed]' : undefined } });
  return h.investor_id;
}

async function remove(user, id, ctx) {
  const h = await load(user, id);
  await db.query('UPDATE holdings SET deleted_at = now(), updated_by = $2 WHERE id = $1', [id, user.id]);
  await audit(db, { ...ctx, action: 'delete', entity: 'holding', entityId: id });
  return h.investor_id;
}

// FDs and bonds maturing, policies due for premium or renewal — the reinvestment and service calls coming up.
async function due(user, days = dueWithinDays, userId) {
  const params = [todayIST(), addDays(todayIST(), days)];
  const w = [scopeFilter(user, params, { ownerCol: 'i.owner_user_id', branchCol: 'i.branch_id' })];
  if (userId) { params.push(userId); w.push(`i.owner_user_id = $${params.length}`); }
  const { rows } = await db.query(
    `SELECT h.id, h.investor_id, i.name AS client, i.mobile_enc, u.full_name AS rm_name, p.name AS product, p.category, h.provider, h.plan,
            h.invested, h.current_value, h.sum_assured, h.premium, h.premium_freq,
            CASE WHEN h.maturity_date BETWEEN $1 AND $2 THEN 'Matures' ELSE 'Renewal due' END AS event,
            CASE WHEN h.maturity_date BETWEEN $1 AND $2 THEN h.maturity_date ELSE h.renewal_date END AS on_date
       FROM holdings h JOIN products p ON p.code = h.product_code JOIN investors i ON i.id = h.investor_id
       LEFT JOIN users u ON u.id = i.owner_user_id
      WHERE h.deleted_at IS NULL AND h.status = 'active' AND ${w.join(' AND ')}
        AND (h.maturity_date BETWEEN $1 AND $2 OR h.renewal_date BETWEEN $1 AND $2)
      ORDER BY on_date`, params);
  return rows.map(({ mobile_enc: m, ...r }) => ({ ...r, mobile: m ? crypto.decrypt(m) : null }));
}

function validateKind(d) {
  if (d.maturityDate && d.startDate && d.maturityDate < d.startDate) throw badRequest('Maturity date is before the start date');
}

module.exports = { forInvestors, create, update, remove, due, validateKind };
