'use strict';
// Pure opportunity rules. Input: an investor's current metrics; output: what the RM should act on.
// kind: sales (grows business) | service (relationship hygiene) | alert (something happened)
const B = require('../../config/business').opportunity;
const { tiers } = require('../../config/business');
const { monthsBetween, addDays, fyQuarter } = require('../../lib/dates');

// Short rupee figures for titles: ₹1.25 Cr, ₹4.50 L, ₹18,000.
const inr = (n) => {
  const a = Math.abs(n);
  if (a >= 1e7) return `₹${(n / 1e7).toFixed(2)} Cr`;
  if (a >= 1e5) return `₹${(n / 1e5).toFixed(2)} L`;
  return `₹${Math.round(n).toLocaleString('en-IN')}`;
};
const byValue = (v, hi, mid) => (v >= hi ? 1 : v >= mid ? 2 : 3);

// Condition-based rules: re-evaluated on every import / daily run.
// When a condition stops being true, the open opportunity is closed automatically.
const CONDITION_RULES = [
  // NJ goal-gap figures are left out on purpose: goals are often entered loosely, so they are not a reliable call list.
  {
    type: 'NO_SIP', kind: 'sales',
    outcome: (i) => (i.live_sip > 0 ? 'converted' : 'expired'),
    test: (i) => i.mf_aum >= B.noSipMinAum && i.live_sip <= 0,
    build: (i) => ({ title: `${inr(i.mf_aum)} AUM, no live SIP`, value: null,
      detail: 'Invested client with no running SIP. Start a SIP to build recurring flows.',
      priority: byValue(i.mf_aum, 25_00_000, 5_00_000) }),
  },
  {
    type: 'SIP_TOPUP', kind: 'sales',
    outcome: (i) => (i.topup_sip > 0 ? 'converted' : 'expired'),
    test: (i, c) => i.live_sip >= B.topupMinSip && i.topup_sip <= 0 && i.latest_sip_date
      && monthsBetween(i.latest_sip_date, c.asOn) >= B.topupMinMonthsSinceSip,
    build: (i, c) => {
      const add = Math.max(500, Math.round((i.live_sip * B.topupSuggestPct) / 500) * 500);
      return { title: `SIP top-up: +${inr(add)}/month suggested`, value: add * 12,
        detail: `Live SIP ${inr(i.live_sip)}, no new SIP for ${monthsBetween(i.latest_sip_date, c.asOn)} months and no top-up.`,
        priority: byValue(i.live_sip, 25_000, 10_000) };
    },
  },
  {
    type: 'ELSS_SEASON', kind: 'sales',
    outcome: (i) => (i.tax_sales_fy > 0 || i.elss_sip > 0 ? 'converted' : 'expired'),
    test: (i, c) => B.elssMonths.includes(Number(c.asOn.slice(5, 7))) && i.mf_aum >= B.elssMinAum
      && i.tax_sales_fy <= 0 && i.elss_sip <= 0,
    build: (i) => ({ title: 'Tax-saving (ELSS) not done this FY', value: B.elssSuggest,
      detail: 'No ELSS purchase or SIP this financial year. Offer 80C investment before 31 March.',
      priority: byValue(i.mf_aum, 25_00_000, 5_00_000) }),
  },
  {
    type: 'WIN_BACK', kind: 'sales',
    outcome: (i) => (i.mf_aum > 0 ? 'converted' : 'expired'),
    test: (i) => i.mf_aum <= 0 && i.net_sales_fy <= -B.winBackMinOutflow,
    build: (i) => ({ title: 'Client fully redeemed — win back', value: Math.abs(i.net_sales_fy),
      detail: `No MF holdings left (${inr(Math.abs(i.net_sales_fy))} net outflow in the report's FY). Understand why and re-engage.`,
      priority: byValue(Math.abs(i.net_sales_fy), 10_00_000, 2_00_000) }),
  },
  {
    type: 'REVIEW_DUE', kind: 'service',
    // Platinum and Gold must be met every quarter; Silver on its cadence. (All clients show on the
    // Quarterly reviews page; these top tiers also land on the RM's action list.)
    test: (i, c) => {
      if (['platinum', 'gold'].includes(i.tier)) return !i.last_review_ymd || i.last_review_ymd < fyQuarter(c.asOn).start;
      const t = tiers.find((x) => x.code === i.tier);
      if (!t || t.code !== 'silver') return false;
      return !i.last_review_ymd || addDays(i.last_review_ymd, t.reviewEveryDays) <= c.asOn;
    },
    build: (i) => ({ title: `${i.tier[0].toUpperCase()}${i.tier.slice(1)} client — quarterly review due`, value: null,
      detail: i.last_review_ymd ? `Last review ${i.last_review_ymd}.` : 'No review recorded yet.',
      priority: i.tier === 'platinum' ? 1 : 2 }),
  },
  {
    type: 'LOW_XIRR', kind: 'service',
    test: (i) => i.xirr !== null && i.xirr < B.lowXirrPct && i.mf_aum >= B.lowXirrMinAum && i.nj_age_years >= 1,
    build: (i) => ({ title: `XIRR ${i.xirr}% — review portfolio`, value: null,
      detail: 'Returns below threshold. Check scheme mix and explain performance before the client asks.',
      priority: byValue(i.mf_aum, 50_00_000, 10_00_000) }),
  },
  {
    type: 'EWA_ACTIVATION', kind: 'service',
    outcome: (i) => (i.active_ewa > 0 ? 'converted' : 'expired'),
    test: (i) => i.active_ewa <= 0 && i.mf_aum >= B.ewaMinAum,
    build: () => ({ title: 'No active E-Wealth account', value: null,
      detail: 'Activate the E-Wealth account so the client can transact and view statements digitally.', priority: 3 }),
  },
];

// Event-based alerts: created when an import detects a change; stay open until the RM acts.
const EVENT_RULES = {
  sip_stopped:   (e) => ({ type: 'SIP_STOPPED', kind: 'alert', priority: e.amount >= 10_000 ? 1 : 2,
    title: `SIP of ${inr(e.amount)}/month stopped`, value: e.amount * 12,
    detail: 'Call within 48 hours: find the reason and try to restart.' }),
  sip_reduced:   (e) => ({ type: 'SIP_REDUCED', kind: 'alert', priority: 2,
    title: `SIP reduced by ${inr(e.amount)}/month`, value: e.amount * 12, detail: 'Check why the SIP was reduced.' }),
  redemption:    (e) => ({ type: 'BIG_REDEMPTION', kind: 'alert', priority: e.amount >= 10_00_000 ? 1 : 2,
    title: `Redemption of ~${inr(e.amount)}`, value: e.amount,
    detail: 'Large outflow since last report. Understand the need; offer to reinvest surplus.' }),
  new_investor:  () => ({ type: 'WELCOME', kind: 'service', priority: 2, title: 'New investor — welcome call',
    value: null, detail: 'Introduce yourself, collect contact details, risk profile and goals.' }),
};

const DUE_DAYS = B.dueDays;

module.exports = { CONDITION_RULES, EVENT_RULES, DUE_DAYS };
