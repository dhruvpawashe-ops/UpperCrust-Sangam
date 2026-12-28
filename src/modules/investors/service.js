'use strict';
const db = require('../../db/pool');
const { fyStart, todayIST } = require('../../lib/dates');
const crypto = require('../../lib/crypto');
const { scopeFilter } = require('../../middleware/rbac');
const { assertInvestorAccess } = require('./access');
const { audit } = require('../../lib/audit');
const { notFound } = require('../../lib/errors');
const reviews = require('../reviews/service');
const holdings = require('../holdings/service');

// Share of the MF book built through SIPs (NJ's "MF SIP AUM to Total MF AUM").
const SIP_PCT = 'round(100 * i.sip_aum / NULLIF(i.mf_aum, 0), 1)';

const SORTS = {
  aum: 'i.total_aum DESC', sip: 'i.live_sip DESC', name: 'lower(i.name) ASC', xirr: 'i.xirr DESC NULLS LAST',
  net_sales: 'i.net_sales_fy DESC', sip_pct: `${SIP_PCT} DESC NULLS LAST`, gain: '(i.mf_aum - i.total_investment) DESC', contacted: 'i.last_contacted_at ASC NULLS FIRST',
};

function buildWhere(user, f, params) {
  const w = [scopeFilter(user, params, { ownerCol: 'i.owner_user_id', branchCol: 'i.branch_id' })];
  if (f.inFeed !== 'all') w.push('i.in_latest_feed');
  if (f.q) { params.push(`%${f.q.toLowerCase()}%`); w.push(`(lower(i.name) LIKE $${params.length} OR lower(h.name) LIKE $${params.length})`); }
  if (f.tier) { params.push(f.tier); w.push(`i.tier = $${params.length}`); }
  if (f.ownerId) { params.push(f.ownerId); w.push(`i.owner_user_id = $${params.length}`); }
  if (f.unassigned) w.push('i.owner_user_id IS NULL');
  if (f.householdId) { params.push(f.householdId); w.push(`i.household_id = $${params.length}`); }
  if (f.segment === 'no_sip') w.push('i.mf_aum > 0 AND i.live_sip = 0');
  if (f.segment === 'sip') w.push('i.live_sip > 0');
  if (f.segment === 'new') { params.push(fyStart(todayIST())); w.push(`i.nj_start_date >= $${params.length}`); }
  // "Clients" means money invested or a live SIP — the same count every other screen shows. Zero-balance accounts
  // from the NJ list are kept and shown only when asked for (or found by search).
  if (f.segment === 'dormant') w.push('NOT (i.total_aum > 0 OR i.live_sip > 0)');
  else if (f.segment !== 'everyone' && !f.householdId && !f.q) w.push('(i.total_aum > 0 OR i.live_sip > 0)');
  if (f.segment === 'not_contacted_90') w.push(`(i.last_contacted_at IS NULL OR i.last_contacted_at < now() - interval '90 days') AND i.total_aum > 0`);
  return w.join(' AND ');
}

async function list(user, f) {
  const params = [];
  const where = buildWhere(user, f, params);
  const from = `FROM investors i LEFT JOIN households h ON h.id = i.household_id LEFT JOIN users u ON u.id = i.owner_user_id`;
  const { rows: [agg] } = await db.query(
    `SELECT count(*)::int AS total, coalesce(sum(i.total_aum),0) AS aum, coalesce(sum(i.live_sip),0) AS sip,
            coalesce(sum(i.lumpsum_gap),0) AS gap ${from} WHERE ${where}`, params);
  params.push(f.pageSize, (f.page - 1) * f.pageSize);
  const { rows } = await db.query(
    `SELECT i.id, i.name, i.tier, h.id AS household_id, h.name AS household, u.full_name AS rm_name, i.rm_code,
            i.total_aum, i.mf_aum, i.equity_pct, i.live_sip, i.net_sales_fy, i.xirr, i.mf_aum - i.total_investment AS gain,
            i.sip_aum, ${SIP_PCT}::float AS sip_pct,
            i.nj_age_years, i.in_latest_feed, i.last_contacted_at, i.last_review_at, i.owner_override IS NOT NULL AS moved_by_admin
       ${from} WHERE ${where} ORDER BY ${SORTS[f.sort] || SORTS.aum}, i.id
      LIMIT $${params.length - 1} OFFSET $${params.length}`, params);
  return { ...agg, page: f.page, pageSize: f.pageSize, rows };
}

// Full client list for Excel, same filters and scope as the Clients page. PAN and mobile are decrypted for the export
// (the route audits every export); RMs only ever get their own clients because buildWhere scopes by owner.
const EXPORT_COLS = [
  ['Client', 'name'], ['Family', 'household'], ['RM', 'rm_name'], ['Tier', 'tier'], ['UCC', 'ucc'], ['PAN', 'pan'], ['Mobile', 'mobile'], ['Email', 'email'],
  ['Birthday', 'dob'], ['Age', 'age_years'], ['Gender', 'gender'], ['Tax status', 'tax_status'], ['City', 'city'],
  ['Total AUM', 'total_aum'], ['MF AUM', 'mf_aum'], ['Equity AUM', 'equity_aum'], ['Debt AUM', 'debt_aum'], ['Gold AUM', 'gold_aum'], ['Cash AUM', 'cash_aum'],
  ['Equity %', 'equity_pct'], ['Invested', 'total_investment'], ['Gain', 'gain'], ['XIRR %', 'xirr'],
  ['Live SIP', 'live_sip'], ['SIP count', 'live_sip_count'], ['SIP AUM', 'sip_aum'], ['SIP AUM % of MF AUM', 'sip_pct'], ['SIPs started FY', 'sip_gross_fy'], ['SIPs closed FY', 'sip_closed_fy'],
  ['Net sales FY', 'net_sales_fy'], ['Redemptions FY', 'redemptions_fy'], ['SWP', 'swp_amount'],
  ['PMS AUM', 'pms_aum'], ['With NJ since (years)', 'nj_account_years'], ['Last contacted', 'last_contacted_at'], ['Last review', 'last_review_at'],
];
const EXPORT_MAX = 20000;
const TEXT_COLS = new Set(['ucc', 'pan', 'mobile', 'email', 'name', 'household']); // kept as text so Excel keeps leading zeros
async function exportRows(user, f) {
  const params = [];
  const where = buildWhere(user, f, params);
  params.push(EXPORT_MAX);
  const { rows } = await db.query(
    `SELECT i.*, h.name AS household, u.full_name AS rm_name, i.mf_aum - i.total_investment AS gain, ${SIP_PCT}::float AS sip_pct
       FROM investors i LEFT JOIN households h ON h.id = i.household_id LEFT JOIN users u ON u.id = i.owner_user_id
      WHERE ${where} ORDER BY ${SORTS[f.sort] || SORTS.aum}, i.id LIMIT $${params.length}`, params);
  const num = (v) => (v === null || v === undefined || v === '' ? null : Number(v));
  const day = (v) => (v ? new Date(v).toISOString().slice(0, 10) : null);
  return {
    columns: EXPORT_COLS.map(([l]) => l),
    rows: rows.map((r) => {
      const x = { ...r, pan: crypto.decrypt(r.pan_enc), mobile: crypto.decrypt(r.mobile_enc), email: crypto.decrypt(r.email_enc),
        ucc: (r.ucc || []).join(', '), dob: day(r.dob), last_contacted_at: day(r.last_contacted_at), last_review_at: day(r.last_review_at) };
      return EXPORT_COLS.map(([, k]) => (TEXT_COLS.has(k) ? x[k] ?? null : typeof x[k] === 'string' && /^-?\d+(\.\d+)?$/.test(x[k]) ? num(x[k]) : x[k] ?? null));
    }),
  };
}

function decryptProfile(inv) {
  const mobile = crypto.decrypt(inv.mobile_enc);
  const email = crypto.decrypt(inv.email_enc);
  const out = { ...inv, mobile, email, pan: inv.pan_last4 ? `••••••${inv.pan_last4}` : null };
  delete out.mobile_enc; delete out.email_enc; delete out.pan_enc;
  return out;
}

// The client's tickets, only those this person may open (see tickets/service visibility).
function ticketsFor(user, id) {
  const params = [id];
  const vis = require('../tickets/service').visibility(user, params);
  return db.query(`SELECT t.id, t.number, t.subject, t.status, t.priority, t.due_at, t.sla_breached, c.name AS category
       FROM tickets t JOIN ticket_categories c ON c.id = t.category_id
       LEFT JOIN users ru ON ru.id = t.rm_user_id LEFT JOIN users rb ON rb.id = t.raised_by
      WHERE t.investor_id = $1 AND ${vis} ORDER BY t.created_at DESC LIMIT 50`, params);
}

async function get360(user, id) {
  await assertInvestorAccess(user, id);
  const { rows: [inv] } = await db.query(
    `SELECT i.*, h.name AS household, u.full_name AS rm_name FROM investors i
       LEFT JOIN households h ON h.id = i.household_id LEFT JOIN users u ON u.id = i.owner_user_id
      WHERE i.id = $1`, [id]);
  const [history, events, household, opps, activities, tasks, tickets, reviewData, held] = await Promise.all([
    db.query(`SELECT as_on_date, total_aum, mf_aum, live_sip, net_investment, xirr FROM investor_snapshots
               WHERE investor_id = $1 ORDER BY as_on_date`, [id]),
    db.query(`SELECT e.event_type, e.old_value, e.new_value, e.amount, b.as_on_date FROM investor_events e
               JOIN import_batches b ON b.id = e.batch_id WHERE e.investor_id = $1 ORDER BY e.id DESC LIMIT 50`, [id]),
    db.query(`SELECT id, name, total_aum, live_sip, tier FROM investors
               WHERE household_id = $1 AND in_latest_feed ORDER BY total_aum DESC`, [inv.household_id]),
    db.query(`SELECT id, type, kind, title, detail, potential_value, priority, status, due_date, created_at, closed_at,
                     closed_reason FROM opportunities WHERE investor_id = $1 AND type NOT LIKE 'NEED_GAP%' ORDER BY status IN ('open','in_progress') DESC,
                     created_at DESC LIMIT 50`, [id]),
    db.query(`SELECT a.id, a.type, a.subject, a.notes, a.outcome, a.amount_committed, a.occurred_at, u.full_name AS by
                FROM activities a JOIN users u ON u.id = a.created_by WHERE a.investor_id = $1
               ORDER BY a.occurred_at DESC LIMIT 100`, [id]),
    db.query(`SELECT t.id, t.title, t.status, t.priority, t.due_at, u.full_name AS assignee FROM tasks t
                JOIN users u ON u.id = t.assigned_to WHERE t.investor_id = $1 ORDER BY t.status = 'open' DESC, t.due_at
               LIMIT 50`, [id]),
    ticketsFor(user, id),
    reviews.forInvestor(id),
    holdings.forInvestors([id]),
  ]);
  return {
    investor: decryptProfile(inv), history: history.rows, events: events.rows, household: household.rows,
    opportunities: opps.rows, activities: activities.rows, tasks: tasks.rows, tickets: tickets.rows,
    reviews: reviewData.reviews, products: reviewData.products, holdings: held,
  };
}

const PLAIN = { dob: 'dob', anniversary: 'anniversary', city: 'city', occupation: 'occupation',
  riskProfile: 'risk_profile', kycStatus: 'kyc_status', nomineeStatus: 'nominee_status',
  preferredChannel: 'preferred_channel', profileNotes: 'profile_notes', tags: 'tags' };

async function updateProfile(user, id, data, ctx) {
  await assertInvestorAccess(user, id);
  const sets = []; const params = [id];
  const add = (col, v) => { params.push(v); sets.push(`${col} = $${params.length}`); };
  for (const [k, col] of Object.entries(PLAIN)) if (data[k] !== undefined) add(col, data[k]);
  if (data.mobile !== undefined) add('mobile_enc', crypto.encrypt(data.mobile));
  if (data.email !== undefined) add('email_enc', crypto.encrypt(data.email));
  if (data.pan !== undefined) {
    add('pan_enc', crypto.encrypt(data.pan));
    add('pan_last4', data.pan ? data.pan.slice(-4) : null);
  }
  if (!sets.length) return;
  const { rowCount } = await db.query(`UPDATE investors SET ${sets.join(', ')}, updated_at = now() WHERE id = $1`, params);
  if (!rowCount) throw notFound();
  const changed = Object.keys(data).reduce((o, k) => ({ ...o, [k]: ['mobile', 'email', 'pan'].includes(k) ? '[changed]' : data[k] }), {});
  await audit(db, { ...ctx, action: 'update_profile', entity: 'investor', entityId: id, after: changed });
}

async function revealPan(user, id, ctx) {
  await assertInvestorAccess(user, id);
  const { rows: [r] } = await db.query('SELECT pan_enc FROM investors WHERE id = $1', [id]);
  await audit(db, { ...ctx, action: 'reveal_pan', entity: 'investor', entityId: id });
  return crypto.decrypt(r.pan_enc);
}

async function household(user, id) {
  const params = [id];
  const scope = scopeFilter(user, params, { ownerCol: 'i.owner_user_id', branchCol: 'i.branch_id' });
  const { rows: [h] } = await db.query('SELECT * FROM households WHERE id = $1', [id]);
  if (!h) throw notFound('Household not found');
  const { rows } = await db.query(
    `SELECT i.id, i.name, i.tier, i.total_aum, i.mf_aum, i.live_sip, i.xirr, i.mf_aum - i.total_investment AS gain, u.full_name AS rm_name
       FROM investors i LEFT JOIN users u ON u.id = i.owner_user_id
      WHERE i.household_id = $1 AND i.in_latest_feed AND ${scope} ORDER BY i.total_aum DESC`, params);
  if (!rows.length) throw notFound('Household not found');
  return { household: h, members: rows };
}

module.exports = { exportRows, list, get360, updateProfile, revealPan, household };
