'use strict';
// Pure-logic tests (no database needed).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const matcher = require('../src/modules/imports/matcher');
const diff = require('../src/modules/imports/diff');
const { CONDITION_RULES } = require('../src/modules/opportunities/rules');
const { parseDMY } = require('../src/lib/dates');

test('dates: dd-mm-yyyy parsing rejects impossible dates', () => {
  assert.equal(parseDMY('02-12-2026'), '2026-12-02');
  assert.equal(parseDMY('31-02-2026'), null);
  assert.equal(parseDMY('-'), null);
});

test('matcher: same-name investors keep their identity even when listed in swapped order', () => {
  const existing = [
    { id: 'A', base_key: 'k', ident_key: 'k', rm_code: 'rm', nj_start_date: '2017-11-28', net_investment: 5_775_658, mf_aum: 10_290_470 },
    { id: 'B', base_key: 'k', ident_key: 'k#2', rm_code: 'rm', nj_start_date: '2017-11-24', net_investment: 452_985, mf_aum: 934_954 },
  ];
  const rows = [
    { base_key: 'k', rm_key: 'rm', nj_age_years: 9.04, net_investment: 455_000, mf_aum: 940_000 },
    { base_key: 'k', rm_key: 'rm', nj_age_years: 9.03, net_investment: 5_790_000, mf_aum: 10_100_000 },
  ];
  const m = matcher.match(rows, existing, '2026-12-16', new Set(['k', 'k#2']));
  assert.equal(m[0].investorId, 'B');
  assert.equal(m[1].investorId, 'A');
});

test('matcher: genuinely new duplicate gets a fresh ident key', () => {
  const m = matcher.match([{ base_key: 'x', rm_key: 'r', nj_age_years: 1 }, { base_key: 'x', rm_key: 'r', nj_age_years: 2 }],
    [], '2026-12-02', new Set());
  assert.deepEqual(m.map((x) => x.identKey).sort(), ['x', 'x#2']);
});

test('diff: SIP stop and redemption are detected', () => {
  const ev = diff.events({ in_latest_feed: true, rm_code: 'r', live_sip: 10000, net_investment: 900000, mf_aum: 1e6 },
    { rm_key: 'r', live_sip: 0, net_investment: 500000, mf_aum: 6e5 }, 'id');
  assert.deepEqual(ev.map((e) => e.event_type).sort(), ['redemption', 'sip_stopped']);
});

test('rules: AUM without SIP is a SIP opportunity', () => {
  const r = CONDITION_RULES.find((x) => x.type === 'NO_SIP');
  assert.equal(r.test({ mf_aum: 5_00_000, live_sip: 0 }, { asOn: '2026-12-02' }), true);
  assert.equal(r.test({ mf_aum: 5_00_000, live_sip: 1000 }, { asOn: '2026-12-02' }), false);
});

test('sip report: pending debits are not bounces; reason read from a "Remarks" column', () => {
  const XLSX = require('xlsx');
  const sip = require('../src/modules/sips/parser');
  const head = ['Sr No.', 'NJ Trxn ID', 'Transaction Date', 'Trxn Type', 'Investor', 'Scheme', 'Investment Amt', 'Bank Name', 'Trxn Status', 'Actual Status', 'Remarks'];
  const rows = [
    [1, '101', '09/12/2026', 'Purchase(SIP)', 'A', 'X Fund - Gr', '2,000.00', 'HDFC Bank', 'PROCESSED', 'Processed', '-'],
    [2, '102', '09/12/2026', 'Purchase(SIP)', 'B', 'Y Fund - Gr', '3,000.00', 'HDFC Bank', 'PENDING', 'Pending', '-'],
    [3, '103', '09/12/2026', 'Purchase(SIP)', 'C', 'Z Fund - Gr', '5,000.00', 'SBI', 'CANCELED', 'Cancelled', 'BALANCE INSUFFICIENT'],
    [4, '104', '09/12/2026', 'Purchase(SIP)', 'D', 'Defence Fund - Gr', '60,000.00', 'SBI', 'REJECTED', 'Rejected', 'Rejected by RTA due to Aadhar-EKYC Investment amount exceeds Rs.50000/'],
  ];
  const ws = XLSX.utils.aoa_to_sheet([['Stock Exchange Transaction Report'], ['Purchase Transactions'], head, ...rows]);
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'S');
  const out = sip.parse(XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }));
  assert.deepEqual(out.errors, []);
  assert.equal(out.rows.length, 3, 'the pending debit is left out');
  assert.match(out.warnings[0], /1 transaction is still pending/);
  const by = Object.fromEntries(out.rows.map((r) => [r.nj_trxn_id, r]));
  assert.equal(by['101'].status, 'processed');
  assert.equal(by['103'].reason_group, 'Low balance');
  assert.equal(by['104'].reason_group, 'Investment limit');
});

test('sip report: an all-pending report says so; a repeated transaction is counted once', () => {
  const XLSX = require('xlsx');
  const sip = require('../src/modules/sips/parser');
  const head = ['NJ Trxn ID', 'Transaction Date', 'Trxn Type', 'Investor', 'Scheme', 'Investment Amt', 'Actual Status'];
  const book = (rows) => {
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([head, ...rows]), 'S');
    return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  };
  const allPending = sip.parse(book([['201', '14/12/2026', 'Purchase(SIP)', 'A', 'X', '2000', 'PENDING'], ['202', '14/12/2026', 'Purchase(SIP)', 'B', 'Y', '3000', 'PENDING']]));
  assert.match(allPending.errors[0], /All 2 transactions in this report are still pending/);
  const twice = sip.parse(book([['301', '05/12/2026', 'Purchase(SIP)', 'A', 'X', '2000', 'PROCESSED'], ['301', '05/12/2026', 'Purchase(SIP)', 'A', 'X', '2000', 'PROCESSED']]));
  assert.deepEqual(twice.errors, []);
  assert.equal(twice.rows.length, 1);
  assert.match(twice.warnings[0], /listed twice/);
});

test('transaction report: both halves of NJ Processed Transaction Detail parse; kinds and direction are right', () => {
  const XLSX = require('xlsx');
  const txns = require('../src/modules/txns/parser');
  const { kindOf } = require('../src/modules/txns/kinds');
  const book = (side, head, rows) => {
    const ws = XLSX.utils.aoa_to_sheet([['Processed Transaction Detail Report ( 01-11-2026 To 30-11-2026 ) | Trxn Date Wise'], [], [side], head, ...rows,
      ['Note :'], ['1) In Trxn Mode, NE = Non Exchange Transactions']]);
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'S');
    return XLSX.write(wb, { type: 'buffer', bookType: 'xls' });
  };
  const buy = txns.parse(book('IPO,PIP,SIP,TIN,STP,Dividend Reinvest & Switch In',
    ['Sr. No.', 'Trxn Mode', 'Partner/Employee', 'Group', 'Investor', 'Type', 'Purchase Date', 'Folio No/Demat A/C', 'Scheme', 'ISIN', 'NAV(₹)', 'Purchase units', 'Inv. Amount(₹)', 'Balance Unit', 'Post Date'],
    [[1, 'EP', 'RM A', 'Shah', 'Asha Shah', 'PIP (SIP)', '05-11-2026', '123', 'Fund A - Gr', 'INF1', 10, 100, '1,000.00', 100, '06-11-2026'],
     [2, 'NE', 'RM A', 'Shah', 'Asha Shah', 'SWI (STP)', '07-11-2026', '123', 'Fund B - Gr', 'INF2', 20, 50, 1000, 50, '08-11-2026'],
     [3, 'NE', 'RM A', 'Shah', 'Asha Shah', 'PIP (SIP)', '05-11-2026', '123', 'Fund A - Gr', 'INF1', 10, 100, 1000, 200, '06-11-2026']]));
  assert.deepEqual(buy.errors, []);
  assert.equal(buy.side, 'purchase'); assert.equal(buy.from, '2026-11-01'); assert.equal(buy.to, '2026-11-30');
  assert.deepEqual(buy.rows.map((r) => r.kind), ['sip', 'stp_in', 'sip']);
  assert.equal(buy.rows[0].amount, 1000); assert.equal(buy.rows[0].post_date, '2026-11-06'); assert.equal(buy.rows[0].txn_date, '2026-11-05');
  assert.notEqual(buy.rows[0].row_key, buy.rows[2].row_key, 'two identical rows are two transactions');

  const sell = txns.parse(book('Redemption, SWP, STP & Switch Out',
    ['Sr. No.', 'Trxn Mode', 'Partner/Employee', 'Group', 'Investor', 'Type', 'Redemption Date', 'Folio No', 'Scheme', 'ISIN', 'NAV(₹)', 'Redemption Units', 'Redemption Amount(₹)', 'Exit Load(₹)', 'TDS(₹)', 'Post Date'],
    [[1, 'NE', 'RM A', 'Shah', 'Asha Shah', 'RED', '10-11-2026', '123', 'Fund A - Gr', 'INF1', 11, 50, '-550.00', 5.5, 0, '11-11-2026'],
     [2, 'NE', 'RM A', 'Shah', 'Asha Shah', 'SWP', '15-11-2026', '123', 'Fund A - Gr', 'INF1', 11, 10, 110, 0, 0, '16-11-2026'],
     [3, 'NE', 'RM A', 'Shah', 'Asha Shah', 'SWO (STP)', '07-11-2026', '123', 'Fund C - Gr', 'INF3', 5, 200, 1000, 0, 0, '08-11-2026']]));
  assert.deepEqual(sell.errors, []);
  assert.equal(sell.side, 'redemption');
  assert.deepEqual(sell.rows.map((r) => [r.kind, r.direction]), [['redemption', 'out'], ['swp', 'out'], ['stp_out', 'out']]);
  assert.equal(sell.rows[0].amount, 550, 'amounts are positive; the kind says which way'); assert.equal(sell.rows[0].exit_load, 5.5);
  assert.equal(sell.rows[0].txn_date, '2026-11-10', 'the trade date, not the post date');

  assert.equal(kindOf('RED (SWP)'), 'swp'); assert.equal(kindOf('TIN (STP)'), 'stp_in'); assert.equal(kindOf('SWO'), 'switch_out');
  assert.equal(kindOf('Div R'), 'div_reinvest'); assert.equal(kindOf('PIP'), 'lumpsum'); assert.equal(kindOf('IPO'), 'nfo');
  assert.match(txns.parse(book('x', ['Sr. No.', 'Investor', 'Type'], [[1, 'A', 'PIP']])).errors.join(), /missing column/i);
});

test('NJ codes: MyAdvisor Godhra Branch is a team member, not a house account', () => {
  const { analyse } = require('../src/modules/org/rmlink');
  assert.deepEqual(analyse('MyAdvisor Godhra Branch'), { house: false, branch: 'Godhra', name: 'MyAdvisor Godhra', key: 'godhra myadvisor' });
  assert.equal(analyse('Uppercrust Wealth Private Limited').house, true);
  assert.equal(analyse('Some Other Branch').house, true);
  assert.equal(analyse('Sureshkumar Solanki Godhra').name, 'Sureshkumar Solanki');
});

test('fund category and fund house read from the scheme name', () => {
  const { categoryOf, amcOf } = require('../src/modules/txns/schemes');
  const cases = {
    'Quant Small Cap Fund - Gr': 'Small cap', 'Aditya Birla Sun Life Multi-Cap Fund - Gr': 'Flexi & multi cap', 'HDFC Defence Fund - Gr': 'Sector & theme',
    'Nippon India Multi - Asset OMNI FOF - Gr': 'Multi asset', 'Motilal Oswal Balance Advantage Fund - Gr': 'Balanced advantage',
    'SBI Medium to Long Term Fund Gr': 'Debt', 'Edelweiss Gold and Silver ETF FoF - Gr': 'Gold & silver', 'Axis ELSS Tax Saver Fund - Gr': 'ELSS (tax saver)',
    'SBI Liquid Fund - Gr': 'Liquid & overnight', 'Parag Parikh Flexi Cap Fund - Reg Gr': 'Flexi & multi cap',
  };
  for (const [n, c] of Object.entries(cases)) assert.equal(categoryOf(n), c, n);
  assert.equal(amcOf('ICICI Prudential Bluechip Fund - Gr'), 'ICICI Prudential');
  assert.equal(amcOf('Parag Parikh Flexi Cap Fund - Reg Gr'), 'Parag Parikh');
});
