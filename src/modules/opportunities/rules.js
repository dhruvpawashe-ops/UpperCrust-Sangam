'use strict';
// Pure opportunity rules. Input: an investor's current metrics; output: what the RM should act on.
// kind: sales (grows business) | service (relationship hygiene) | alert (something happened)
const B = require('../../config/business').opportunity;
const { tiers } = require('../../config/business');
const { monthsBetween, addDays, fyQuarter } = require('../../lib/dates');

const inr = (n) => `₹${Math.round(n).toLocaleString('en-IN')}`;
const byValue = (v, hi, mid) => (v >= hi ? 1 : v >= mid ? 2 : 3);

// Condition-based rules: re-evaluated on every import / daily run.
// When a condition stops being true, the open opportunity is closed automatically.
const CONDITION_RULES = [
  {
    type: 'NEED_GAP_LUMPSUM', kind: 'sales',
    test: (i) => i.lumpsum_gap > 0,
    build: (i) => ({ title: `Lumpsum need gap ${inr(i.lumpsum_gap)}`, value: i.lumpsum_gap,
      detail: `${i.needs_with_gap} mapped goal(s) under-funded. Pitch lumpsum / STP to close the gap.`,
      priority: byValue(i.lumpsum_gap, 50_00_000, 10_00_000) }),
  },
  {
    type: 'NEED_GAP_SIP', kind: 'sales',
    test: (i) => i.sip_gap > 0,
    build: (i) => ({ title: `SIP need gap ${inr(i.sip_gap)}`, value: i.sip_gap,
      detail: 'NJ goal plan shows a SIP shortfall. Propose a new SIP or a top-up.',
      priority: byValue(i.sip_gap, 1_00_000, 25_000) }),
  },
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
    test: (i) => i.mf_aum <= 0 && i.net_sales_fy < 0,
    build: (i) => ({ title: 'Client exited this FY — win back', value: Math.abs(i.net_sales_fy),
      detail: `Fully redeemed (${inr(Math.abs(i.net_sales_fy))} net outflow this FY). Understand why and re-engage.`,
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
