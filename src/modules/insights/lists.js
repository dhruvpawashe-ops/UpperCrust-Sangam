'use strict';
// Ready-made call lists for RMs, each built from columns of the NJ reports:
// PMS prospects, SIP anniversaries due a step-up, family members not yet active, asset-mix talks, clients sitting on a loss,
// birthdays this week and minors about to turn 18 (from the Investor List).
const db = require('../../db/pool');
const B = require('../../config/business').lists;
const { todayIST, addDays } = require('../../lib/dates');
const { ownerScope, hasPms } = require('./scope');
const crypto = require('../../lib/crypto');

const BASE = `FROM investors i LEFT JOIN households h ON h.id = i.household_id LEFT JOIN users u ON u.id = i.owner_user_id`;
const COLS = `i.id, i.name, i.tier, h.name AS family, u.full_name AS rm_name, i.mf_aum, i.total_aum, i.live_sip, i.topup_sip,
              i.latest_sip_date, i.equity_pct, i.equity_aum, i.total_investment, i.xirr, i.nj_age_years, i.mobile_enc, i.dob, i.tax_status`;
const BIRTHDAY_DAYS = 7; const MINOR_DAYS = 90;
const nextDays = (n) => Array.from({ length: n }, (_, k) => addDays(todayIST(), k).slice(5));

// Each list: a filter on investors (i), how to sort, and the money figure that sizes it.
const LISTS = {
  pms: {
    where: () => `i.mf_aum >= ${B.pmsMinMfAum} AND NOT ${hasPms('i')}`,
    order: 'i.mf_aum DESC', value: 'i.mf_aum',
  },
  stepup: {
    where: (p) => { p.push(addDays(todayIST(), -365)); p.push(Number(todayIST().slice(5, 7)));
      return `i.live_sip > 0 AND i.topup_sip = 0 AND i.latest_sip_date <= $${p.length - 1} AND extract(month FROM i.latest_sip_date) = $${p.length}`; },
    order: 'i.live_sip DESC', value: `i.live_sip * ${B.stepUpPct / 100}`,
  },
  family: {
    where: () => `(i.mf_aum <= 0 OR i.live_sip = 0) AND i.household_id IN (
        SELECT household_id FROM investors WHERE in_latest_feed AND household_id IS NOT NULL
         GROUP BY household_id HAVING count(*) >= 2 AND sum(total_aum) >= ${B.familyMinAum} AND max(live_sip) > 0)`,
    order: 'fam.aum DESC, i.name', value: 'i.mf_aum',
    extra: `, fam.aum AS family_aum, fam.members, CASE WHEN i.mf_aum <= 0 THEN 'Zero balance' ELSE 'No SIP' END AS issue`,
    join: `JOIN (SELECT household_id, sum(total_aum) AS aum, count(*)::int AS members FROM investors WHERE in_latest_feed GROUP BY household_id) fam ON fam.household_id = i.household_id`,
  },
  mix: {
    where: () => `i.mf_aum >= ${B.mixMinMfAum} AND (i.equity_pct >= ${B.allEquityPct} OR i.equity_pct < ${B.lowEquityPct})`,
    order: 'i.mf_aum DESC', value: 'i.mf_aum',
    extra: `, i.mf_aum - i.equity_aum AS debt_aum, CASE WHEN i.equity_pct >= ${B.allEquityPct} THEN 'All equity' ELSE 'Mostly debt' END AS issue`,
  },
  birthday: {
    where: (p) => { p.push(nextDays(BIRTHDAY_DAYS)); return `i.dob IS NOT NULL AND to_char(i.dob, 'MM-DD') = ANY($${p.length})`; },
    // Year-end wrap: dates already passed this year (e.g. Jan while we're in Dec) sort after the rest.
    order: `to_char(i.dob, 'MM-DD') < to_char(now() AT TIME ZONE 'Asia/Kolkata', 'MM-DD'), to_char(i.dob, 'MM-DD'), i.total_aum DESC`,
    value: 'i.total_aum',
    extra: `, date_part('year', age(i.dob))::int + CASE WHEN to_char(i.dob, 'MM-DD') = to_char(now() AT TIME ZONE 'Asia/Kolkata', 'MM-DD') THEN 0 ELSE 1 END AS turning`,
  },
  minor: {
    where: (p) => { p.push(todayIST()); p.push(addDays(todayIST(), MINOR_DAYS));
      return `i.tax_status ILIKE '%minor%' AND i.dob IS NOT NULL AND (i.dob + interval '18 years')::date BETWEEN $${p.length - 1} AND $${p.length}`; },
    order: `i.dob`, value: 'i.total_aum', extra: `, (i.dob + interval '18 years')::date AS adult_on`,
  },
  loss: {
    where: () => `i.mf_aum > 0 AND (i.mf_aum < i.total_investment OR i.xirr < 0)`,
    order: '(i.total_investment - i.mf_aum) DESC', value: 'greatest(i.total_investment - i.mf_aum, 0)',
    extra: ', i.mf_aum - i.total_investment AS gain',
  },
};

function build(kind, user, userId) {
  const L = LISTS[kind];
  const params = [];
  const scope = ownerScope(user, userId || null, params);
  const where = `i.in_latest_feed AND ${scope} AND ${L.where(params)}`;
  return { L, params, where, from: `${BASE} ${L.join || ''}` };
}

// Size of every list, for the chips and for Today.
async function counts(user, userId) {
  const out = {};
  await Promise.all(Object.keys(LISTS).map(async (k) => {
    const { L, params, where, from } = build(k, user, userId);
    const { rows: [r] } = await db.query(`SELECT count(*)::int AS n, coalesce(sum(${L.value}), 0) AS value ${from} WHERE ${where}`, params);
    out[k] = r;
  }));
  return out;
}

async function rows(kind, user, userId) {
  const { L, params, where, from } = build(kind, user, userId);
  const { rows: list } = await db.query(`SELECT ${COLS}${L.extra || ''} ${from} WHERE ${where} ORDER BY ${L.order} LIMIT 300`, params);
  // Mobile is decrypted only for the RM's own list, so a WhatsApp draft can open straight to the client.
  const out = list.map(({ mobile_enc: m, ...r }) => ({ ...r, mobile: m ? crypto.decrypt(m) : null }));
  return { kind, rows: out, settings: B };
}

module.exports = { counts, rows, KINDS: Object.keys(LISTS) };
