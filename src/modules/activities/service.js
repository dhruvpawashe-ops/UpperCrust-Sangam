'use strict';
const db = require('../../db/pool');
const { assertInvestorAccess } = require('../investors/access');
const { scopeFilter } = require('../../middleware/rbac');
const { audit } = require('../../lib/audit');
const { notFound, badRequest } = require('../../lib/errors');

const CONTACT_OUTCOMES = new Set(['connected', 'interested', 'not_interested', 'follow_up', 'committed', 'completed']);

async function create(user, d, ctx) {
  return db.tx((c) => createInTx(c, user, d, ctx));
}

// Same as create() but runs inside the caller's transaction (used by quarterly reviews).
async function createInTx(c, user, d, ctx) {
  if (!d.investorId && !d.leadId) throw badRequest('Link the activity to an investor or a lead');
  if (d.investorId) await assertInvestorAccess(user, d.investorId, c);
  if (d.leadId) {
    const params = [d.leadId];
    const ok = await c.query(`SELECT 1 FROM leads l WHERE l.id = $1 AND
      ${scopeFilter(user, params, { ownerCol: 'l.owner_user_id', branchCol: 'l.branch_id' })}`, params);
    if (!ok.rowCount) throw notFound('Lead not found');
  }
  if (d.opportunityId) {
    const o = await c.query('SELECT investor_id FROM opportunities WHERE id = $1', [d.opportunityId]);
    if (!o.rows[0] || o.rows[0].investor_id !== d.investorId) throw badRequest('Opportunity does not belong to this investor');
  }
  const { rows: [a] } = await c.query(
    `INSERT INTO activities (type, investor_id, lead_id, opportunity_id, subject, notes, outcome, amount_committed,
                             occurred_at, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,COALESCE($9::timestamptz, now()),$10) RETURNING *`,
    [d.type, d.investorId || null, d.leadId || null, d.opportunityId || null, d.subject, d.notes || null,
     d.outcome || null, d.amountCommitted ?? null, d.occurredAt || null, user.id]);

  if (d.investorId) {
    const contacted = ['meeting', 'review'].includes(d.type) || CONTACT_OUTCOMES.has(d.outcome);
    await c.query(
      `UPDATE investors SET last_contacted_at = CASE WHEN $2 THEN GREATEST(coalesce(last_contacted_at, $3), $3) ELSE last_contacted_at END,
              last_review_at = CASE WHEN $4 THEN GREATEST(coalesce(last_review_at, $3), $3) ELSE last_review_at END
        WHERE id = $1`, [d.investorId, contacted, a.occurred_at, d.type === 'review']);
    if (d.type === 'review') {
      await c.query(
        `UPDATE opportunities SET status = 'converted', closed_at = now(), closed_by = $2,
                first_action_at = COALESCE(first_action_at, now()), closed_reason = 'Review logged', updated_at = now()
          WHERE investor_id = $1 AND type = 'REVIEW_DUE' AND status IN ('open','in_progress')`, [d.investorId, user.id]);
    }
  }
  if (d.opportunityId) {
    await c.query(
      `UPDATE opportunities SET first_action_at = COALESCE(first_action_at, now()),
              status = CASE WHEN status = 'open' THEN 'in_progress' ELSE status END, updated_at = now()
        WHERE id = $1`, [d.opportunityId]);
  }
  if (d.leadId) {
    await c.query(`UPDATE leads SET stage = CASE WHEN stage = 'new' THEN 'contacted' ELSE stage END,
                     stage_changed_at = CASE WHEN stage = 'new' THEN now() ELSE stage_changed_at END,
                     updated_at = now() WHERE id = $1`, [d.leadId]);
  }
  let followUp = null;
  if (d.followUp) {
    const { rows: [t] } = await c.query(
      `INSERT INTO tasks (title, due_at, assigned_to, created_by, investor_id, lead_id, opportunity_id, priority)
       VALUES ($1,$2,$3,$3,$4,$5,$6,'medium') RETURNING id, title, due_at`,
      [d.followUp.title, d.followUp.dueAt, user.id, d.investorId || null, d.leadId || null, d.opportunityId || null]);
    followUp = t;
  }
  await audit(c, { ...ctx, action: 'create', entity: 'activity', entityId: a.id,
    after: { type: a.type, investor_id: a.investor_id, outcome: a.outcome } });
  return { activity: a, followUp };
}

async function list(user, f) {
  const params = [];
  const w = [scopeFilter(user, params, { ownerCol: 'a.created_by', branchCol: 'u.branch_id' })];
  if (f.userId) { params.push(f.userId); w.push(`a.created_by = $${params.length}`); }
  if (f.type) { params.push(f.type); w.push(`a.type = $${params.length}`); }
  params.push(f.days); w.push(`a.occurred_at >= now() - make_interval(days => $${params.length}::int)`);
  const { rows } = await db.query(
    `SELECT a.id, a.type, a.subject, a.outcome, a.amount_committed, a.occurred_at, u.full_name AS by,
            i.id AS investor_id, i.name AS investor, l.id AS lead_id, l.name AS lead
       FROM activities a JOIN users u ON u.id = a.created_by
       LEFT JOIN investors i ON i.id = a.investor_id LEFT JOIN leads l ON l.id = a.lead_id
      WHERE ${w.join(' AND ')} ORDER BY a.occurred_at DESC LIMIT 300`, params);
  return rows;
}

module.exports = { create, createInTx, list };
