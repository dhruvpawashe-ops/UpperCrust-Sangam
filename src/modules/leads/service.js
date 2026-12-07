'use strict';
const db = require('../../db/pool');
const crypto = require('../../lib/crypto');
const { scopeFilter } = require('../../middleware/rbac');
const { assertInvestorAccess } = require('../investors/access');
const { audit } = require('../../lib/audit');
const { notFound, badRequest, forbidden } = require('../../lib/errors');

const scope = (user, params) => scopeFilter(user, params, { ownerCol: 'l.owner_user_id', branchCol: 'l.branch_id' });

const view = (l) => {
  const out = { ...l, phone: crypto.decrypt(l.phone_enc), email: crypto.decrypt(l.email_enc) };
  delete out.phone_enc; delete out.email_enc;
  return out;
};

async function list(user, f) {
  const params = [];
  const w = [scope(user, params)];
  if (f.stage) { params.push(f.stage); w.push(`l.stage = $${params.length}`); }
  else w.push(`l.stage NOT IN ('won','lost')`);
  if (f.ownerId) { params.push(f.ownerId); w.push(`l.owner_user_id = $${params.length}`); }
  const { rows } = await db.query(
    `SELECT l.*, u.full_name AS owner,
            (l.next_followup_at < now() AND l.stage NOT IN ('won','lost')) AS followup_overdue
       FROM leads l JOIN users u ON u.id = l.owner_user_id
      WHERE ${w.join(' AND ')} ORDER BY l.next_followup_at NULLS LAST, l.created_at DESC LIMIT 500`, params);
  return rows.map(view);
}

async function getScoped(user, id) {
  const params = [id];
  const { rows: [l] } = await db.query(`SELECT l.* FROM leads l WHERE l.id = $1 AND ${scope(user, params)}`, params);
  if (!l) throw notFound('Lead not found');
  return l;
}

async function ownerFor(user, ownerId) {
  if (!ownerId || ownerId === user.id) return { id: user.id, branch_id: user.branch_id };
  if (!['admin', 'head', 'management', 'branch_manager'].includes(user.role)) throw forbidden('You can only own your own leads');
  const { rows: [u] } = await db.query('SELECT id, branch_id FROM users WHERE id = $1 AND is_active', [ownerId]);
  if (!u) throw notFound('Owner not found');
  if (user.role === 'branch_manager' && u.branch_id !== user.branch_id) throw forbidden('Owner must be in your branch');
  return u;
}

async function create(user, d, ctx) {
  const owner = await ownerFor(user, d.ownerId);
  const { rows: [l] } = await db.query(
    `INSERT INTO leads (name, phone_enc, email_enc, city, source, expected_amount, product_interest, owner_user_id,
                        branch_id, next_followup_at, notes, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *`,
    [d.name, crypto.encrypt(d.phone), crypto.encrypt(d.email), d.city || null, d.source, d.expectedAmount ?? null,
     d.productInterest || [], owner.id, owner.branch_id, d.nextFollowupAt || null, d.notes || null, user.id]);
  await audit(db, { ...ctx, action: 'create', entity: 'lead', entityId: l.id, after: { name: l.name, source: l.source } });
  return view(l);
}

async function update(user, id, d, ctx) {
  const before = await getScoped(user, id);
  if (d.stage === 'lost' && !d.lostReason && !before.lost_reason) throw badRequest('Give a reason for losing the lead');
  if (d.convertedInvestorId) await assertInvestorAccess(user, d.convertedInvestorId);
  const sets = []; const p = [id];
  const add = (col, v) => { p.push(v); sets.push(`${col} = $${p.length}`); };
  const map = { name: 'name', city: 'city', source: 'source', expectedAmount: 'expected_amount',
    productInterest: 'product_interest', nextFollowupAt: 'next_followup_at', notes: 'notes',
    lostReason: 'lost_reason', convertedInvestorId: 'converted_investor_id' };
  for (const [k, col] of Object.entries(map)) if (d[k] !== undefined) add(col, d[k]);
  if (d.phone !== undefined) add('phone_enc', crypto.encrypt(d.phone));
  if (d.email !== undefined) add('email_enc', crypto.encrypt(d.email));
  if (d.ownerId !== undefined) {
    const o = await ownerFor(user, d.ownerId);
    add('owner_user_id', o.id); add('branch_id', o.branch_id);
  }
  if (d.stage !== undefined && d.stage !== before.stage) { add('stage', d.stage); sets.push('stage_changed_at = now()'); }
  if (!sets.length) return view(before);
  const { rows: [l] } = await db.query(`UPDATE leads SET ${sets.join(', ')}, updated_at = now() WHERE id = $1 RETURNING *`, p);
  await audit(db, { ...ctx, action: 'update', entity: 'lead', entityId: id,
    before: { stage: before.stage, owner: before.owner_user_id }, after: { stage: l.stage, owner: l.owner_user_id } });
  return view(l);
}

module.exports = { list, create, update };
