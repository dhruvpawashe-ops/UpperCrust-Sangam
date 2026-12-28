'use strict';
// Business rules in one place. Change thresholds here, not inside services.
module.exports = Object.freeze({
  // New logins are firstname@<domain> (firstname.lastname@ if the first name is taken).
  loginDomain: 'uppercrustwealth.com',

  // Client tiers by Total AUM (MF + PMS), ₹
  tiers: [
    { code: 'platinum', min: 1_00_00_000, reviewEveryDays: 90 },   // must also be met every quarter
    { code: 'gold',     min: 50_00_000,   reviewEveryDays: 90 },
    { code: 'silver',   min: 10_00_000,   reviewEveryDays: 180 },
    { code: 'bronze',   min: 1,           reviewEveryDays: 365 },
    { code: 'dormant',  min: -Infinity,   reviewEveryDays: null },
  ],

  opportunity: {
    noSipMinAum: 1_00_000,          // AUM with zero SIP → SIP conversion
    winBackMinOutflow: 50_000,      // fully redeemed this FY: only worth a win-back call above this outflow
    topupMinMonthsSinceSip: 12,     // SIP running this long without top-up
    topupMinSip: 2_000,
    topupSuggestPct: 0.10,
    lowXirrPct: 8,                  // review if XIRR below this…
    lowXirrMinAum: 5_00_000,        // …and AUM above this
    elssMonths: [1, 2, 3],          // Jan–Mar tax season
    elssMinAum: 2_00_000,
    elssSuggest: 1_50_000,
    ewaMinAum: 50_000,
    dueDays: { 1: 3, 2: 7, 3: 14 }, // priority → days to act
  },

  events: {
    redemptionAlertMin: 1_00_000,   // net-investment drop that raises an alert
    sipChangeMin: 500,
  },

  reviews: {
    maxBackdateDays: 45,        // a meeting must be logged within this many days
    unhappyAtOrBelow: 2,        // satisfaction 1–2 alerts the RM's manager
    remindLastDaysOfQuarter: 30, // weekly coverage reminders in the last month of a quarter
  },
  // Ready-made call lists and firm book-health checks (all from the NJ report).
  lists: {
    pmsMinMfAum: 50_00_000,      // MF holding from which a client is worth a PMS conversation
    mixMinMfAum: 25_00_000,      // only flag asset mix on books worth a rebalancing talk
    allEquityPct: 98, lowEquityPct: 30,
    familyMinAum: 10_00_000,     // family must hold at least this for its gaps to matter
    stepUpPct: 10,               // suggested yearly SIP step-up
    staleXirrDays: 30,           // XIRR older than the report by this much is stale
    bigClient: 1_00_00_000,
  },
  tasks: { escalateAfterHours: 48 },
  tickets: { autoCloseResolvedAfterHours: 72, escalateLevel2AtSlaMultiple: 2 },
  leads: { staleAfterDays: 7 },
  opportunities: { untouchedAfterDays: 7 },

  // Measures available for monthly targets (labels come from modules/metrics).
  targetMetrics: ['net_sales', 'lumpsum', 'sip_gross', 'sips_started', 'aum_growth', 'new_accounts', 'interactions', 'reviews', 'conversions'],
  // Measures a head can run a competition on.
  contestMetrics: ['sip_gross', 'sips_started', 'lumpsum', 'net_sales', 'new_accounts', 'aum_growth', 'reviews', 'clients_met', 'interactions', 'conversions'],
});
