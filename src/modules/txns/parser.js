'use strict';
// Parses NJ's "Processed Transaction Detail Report". NJ gives it in two halves, usually two sheets of one file:
// purchases (SIP, PIP, STP in, switch in…) and redemptions (RED and SWO), with slightly different column names.
// Every sheet is read; columns are found by their header text. Pure: no DB access.
const crypto = require('crypto');
const { readGrids } = require('../imports/detect');
const { toNumber } = require('../imports/parser');
const { parseDMY } = require('../../lib/dates');
const { clean } = require('../../lib/text');
const { kindOf, directionOf } = require('./kinds');

// NJ numbers: "1,999.90", "-" or blank. A column the file doesn't have stays empty, not zero.
const num = (v) => { if (v === null || v === undefined) return null; const r = toNumber(v); return r.ok ? r.value : null; };
const key = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
// Each field and the header texts NJ uses for it (compared without spaces or punctuation), best match first.
const FIELDS = {
  mode:     [/^trxnmode$/],
  partner:  [/^partneremployee$/, /^partner$/, /^employee$/],
  group:    [/^group$/],
  investor: [/^investor$/, /^investorname$/],
  type:     [/^type$/, /^trxntype$/, /^transactiontype$/],
  date:     [/^(purchase|redemption|trxn|transaction|switch|swp|stp)date$/, /date$/],
  folio:    [/^foliono/, /^folio/],
  scheme:   [/^scheme$/, /^schemename$/],
  isin:     [/^isin$/],
  nav:      [/^nav/],
  units:    [/^(purchase|redemption|redeemed|switch)?units$/, /units$/],
  amount:   [/^(inv|investment|redemption|redeemed|net|gross|trxn|transaction)?amount/, /amount/],
  exitLoad: [/^exitload/],
  tds:      [/^tds/],
  postDate: [/^postdate$/],
};
const REQUIRED = ['investor', 'type', 'date', 'amount'];

function columns(header) {
  const keys = header.map(key);
  const col = {};
  for (const [f, pats] of Object.entries(FIELDS)) {
    for (const p of pats) {
      // Don't let a generic pattern grab a column another field already owns ("Post Date" is not the trade date).
      const i = keys.findIndex((k, j) => p.test(k) && !Object.values(col).includes(j) && !(f === 'date' && /^postdate$/.test(k)));
      if (i >= 0) { col[f] = i; break; }
    }
  }
  return col;
}

function sideOf(grid, h) {
  const top = grid.slice(0, h).flat().filter((c) => typeof c === 'string').join(' ').toLowerCase();
  if (/redemption|swp|switch ?out|stp ?out/.test(top) && !/switch in/.test(top)) return 'redemption';
  if (/pip|sip|switch in|ipo/.test(top)) return 'purchase';
  return null;
}

// One sheet: its rows, and which half of the report it is.
function parseSheet(grid, seen, out) {
  const h = grid.findIndex((r, i) => i < 15 && r && r.some((c) => key(c) === 'type') && r.some((c) => key(c) === 'investor'));
  if (h < 0) return null;                                    // not a transaction sheet (a cover or notes sheet)
  const col = columns(grid[h]);
  const missing = REQUIRED.filter((f) => col[f] === undefined);
  if (missing.length) return { missing };
  const side = sideOf(grid, h);
  const title = String((grid[0] || []).find((c) => typeof c === 'string') || '');
  const span = title.match(/(\d{2}-\d{2}-\d{4})\s*To\s*(\d{2}-\d{2}-\d{4})/i);
  let bad = 0; let n = 0;
  for (let i = h + 1; i < grid.length; i++) {
    const r = grid[i];
    if (!r || typeof r[0] !== 'number') continue;          // data rows start with a serial number; notes and totals don't
    const v = (f) => (col[f] === undefined ? null : r[col[f]]);
    const date = parseDMY(v('date'));
    const amount = num(v('amount'));
    const type = clean(v('type'));
    const investor = clean(v('investor'));
    if (!date || amount === null || !type || !investor) { bad += 1; continue; }
    const kind = kindOf(type, side);
    const row = {
      txn_date: date, post_date: parseDMY(v('postDate')), kind, direction: directionOf(kind), trxn_type: type,
      trxn_mode: clean(v('mode')) || null, partner: clean(v('partner')) || null, group_name: clean(v('group')) || null,
      investor_name: investor, folio: clean(v('folio')) || null, scheme: clean(v('scheme')) || null, isin: clean(v('isin')) || null,
      nav: num(v('nav')), units: num(v('units')), amount: Math.abs(amount),
      exit_load: num(v('exitLoad')), tds: num(v('tds')),
    };
    // No transaction number in this report: the key is the transaction's own details, plus a count for identical rows.
    const base = [row.trxn_type, row.txn_date, row.folio, row.isin || row.scheme, row.units, row.amount, investor.toLowerCase()].join('|');
    const k = (seen.get(base) || 0) + 1; seen.set(base, k);
    row.row_key = crypto.createHash('sha1').update(`${base}|${k}`).digest('hex');
    out.push(row); n += 1;
  }
  return { side, n, bad, from: span && parseDMY(span[1]), to: span && parseDMY(span[2]) };
}

function parse(buffer) {
  const errors = []; const warnings = [];
  let sheets;
  try { sheets = readGrids(buffer); } catch (e) { return { errors: [e.message], warnings, rows: [] }; }
  const rows = []; const seen = new Map(); const found = [];
  for (const { name, grid } of sheets) {
    const r = parseSheet(grid, seen, rows);
    if (!r) continue;
    if (r.missing) { errors.push(`Sheet "${name}": missing column ${r.missing.join(', ')}`); continue; }
    found.push({ name, ...r });
    if (r.bad) warnings.push(`Sheet "${name}": ${r.bad} row(s) had no date, amount, type or investor and were skipped`);
  }
  if (!found.length && !errors.length) errors.push('Header row not found (looked for the "Investor" and "Type" columns)');
  if (!rows.length && !errors.length) errors.push('No transactions found in the file');
  const dates = rows.map((r) => r.txn_date).sort();
  const dirs = new Set(rows.map((r) => r.direction));
  const spans = found.filter((f) => f.from && f.to);
  return {
    errors, warnings, rows, sheets: found.map(({ name, side, n }) => ({ name, side, n })),
    side: dirs.size > 1 ? 'both' : dirs.has('out') ? 'redemption' : 'purchase',
    from: spans.length ? spans.map((f) => f.from).sort()[0] : dates[0] || null,
    to: spans.length ? spans.map((f) => f.to).sort().pop() : dates[dates.length - 1] || null,
  };
}

module.exports = { parse, columns };
