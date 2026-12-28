'use strict';
// The wealth card: one page with everything a client (or a whole family) holds — the NJ mutual fund book
// plus every FD, PMS, policy and bond the RM has recorded — and the cover protecting it.
const db = require('../../db/pool');
const { scopeFilter } = require('../../middleware/rbac');
const { notFound } = require('../../lib/errors');
const { assertInvestorAccess } = require('../investors/access');
const { latestBatch } = require('../insights/scope');
const { CLASS, COVER, LIABILITY } = require('../../config/holdings');
const { forInvestors } = require('./service');

const PER_YEAR = { monthly: 12, quarterly: 4, half_yearly: 2, yearly: 1, single: 0 };
const n = (v) => Number(v) || 0;

async function members(ids) {
  const { rows } = await db.query(
    `SELECT i.id, i.name, i.tier, i.mf_aum, i.total_aum, i.equity_aum, i.total_investment, i.xirr, i.xirr_as_on, i.live_sip, i.nj_age_years,
            i.household_id, h.name AS family, u.full_name AS rm_name, u.phone AS rm_phone, u.email AS rm_email
       FROM investors i LEFT JOIN households h ON h.id = i.household_id LEFT JOIN users u ON u.id = i.owner_user_id
      WHERE i.id = ANY($1) ORDER BY i.total_aum DESC`, [ids]);
  return rows;
}

function build(people, holdings, asOn) {
  const classes = {}; const cover = {};
  const put = (k, v) => { if (v > 0) classes[k] = (classes[k] || 0) + v; };
  let mfInvested = 0; let weighted = 0; let xirrBase = 0; let equity = 0; let xirrAsOn = null;
  for (const p of people) {
    put('Mutual funds', n(p.mf_aum));
    put('PMS', Math.max(n(p.total_aum) - n(p.mf_aum), 0));
    mfInvested += n(p.total_investment); equity += n(p.equity_aum);
    if (p.xirr !== null && n(p.mf_aum) > 0) {
      weighted += n(p.xirr) * n(p.mf_aum); xirrBase += n(p.mf_aum);
      if (p.xirr_as_on && (!xirrAsOn || p.xirr_as_on < xirrAsOn)) xirrAsOn = p.xirr_as_on;
    }
  }
  let otherInvested = 0; let liabilities = 0; let premiums = 0;
  const active = holdings.filter((h) => h.status === 'active');
  for (const h of active) {
    const value = n(h.current_value) || n(h.invested);
    if (LIABILITY.has(h.product_code)) { liabilities += value; continue; }
    if (CLASS[h.product_code]) { put(CLASS[h.product_code], value); otherInvested += n(h.invested) || value; }
    if (COVER[h.product_code] && n(h.sum_assured)) cover[COVER[h.product_code]] = (cover[COVER[h.product_code]] || 0) + n(h.sum_assured);
    if (h.premium) premiums += n(h.premium) * (PER_YEAR[h.premium_freq] ?? 1);
  }
  const mf = classes['Mutual funds'] || 0;
  const wealth = Object.values(classes).reduce((a, v) => a + v, 0);
  return {
    asOn,
    wealth, liabilities, net: wealth - liabilities,
    classes: Object.entries(classes).map(([name, value]) => ({ name, value, share: wealth ? (100 * value) / wealth : 0 })).sort((a, b) => b.value - a.value),
    mf: { value: mf, invested: mfInvested, gain: mf - mfInvested, xirr: xirrBase ? weighted / xirrBase : null, xirrAsOn,
      sip: people.reduce((a, p) => a + n(p.live_sip), 0), equity, debt: Math.max(mf - equity, 0) },
    cover: Object.entries(cover).map(([name, value]) => ({ name, value })), premiums,
    invested: mfInvested + otherInvested,
    holdings: active.map((h) => ({ id: h.id, investor_id: h.investor_id, product: h.product, product_code: h.product_code, provider: h.provider, plan: h.plan,
      value: n(h.current_value) || n(h.invested) || null, invested: h.invested, sum_assured: h.sum_assured, premium: h.premium, premium_freq: h.premium_freq,
      rate: h.rate, maturity_date: h.maturity_date, renewal_date: h.renewal_date, reference_last4: h.reference_last4, category: h.category })),
    members: people.map((p) => ({ id: p.id, name: p.name, mf_aum: p.mf_aum, pms: Math.max(n(p.total_aum) - n(p.mf_aum), 0), sip: p.live_sip, xirr: p.xirr,
      other: active.filter((h) => h.investor_id === p.id && CLASS[h.product_code]).reduce((a, h) => a + (n(h.current_value) || n(h.invested)), 0) })),
  };
}

async function forInvestor(user, id) {
  await assertInvestorAccess(user, id);
  const [people, holdings, batch] = await Promise.all([members([id]), forInvestors([id]), latestBatch()]);
  const p = people[0];
  return { kind: 'client', title: p.name, family: p.family, householdId: p.household_id, since: p.nj_age_years,
    rm: { name: p.rm_name, phone: p.rm_phone, email: p.rm_email }, ...build(people, holdings, batch?.as_on_date) };
}

async function forFamily(user, householdId) {
  const params = [householdId];
  const scope = scopeFilter(user, params, { ownerCol: 'i.owner_user_id', branchCol: 'i.branch_id' });
  const { rows } = await db.query(
    `SELECT i.id FROM investors i WHERE i.household_id = $1 AND ${scope}
        AND (i.in_latest_feed OR EXISTS (SELECT 1 FROM holdings x WHERE x.investor_id = i.id AND x.deleted_at IS NULL))`, params);
  if (!rows.length) throw notFound('Family not found');
  const ids = rows.map((r) => r.id);
  const [people, holdings, batch] = await Promise.all([members(ids), forInvestors(ids), latestBatch()]);
  const head = people[0];
  return { kind: 'family', title: `${head.family || head.name} family`, family: head.family, householdId,
    rm: { name: head.rm_name, phone: head.rm_phone, email: head.rm_email }, ...build(people, holdings, batch?.as_on_date) };
}

module.exports = { forInvestor, forFamily };
