'use strict';
// Parses the NJ "Investor List" export: one row per investor, ~80 columns. It holds everything the
// Business Insight report has (current financial year) plus PAN, UCC, mobile, birthday, asset split,
// SIP gross / closed, redemptions, SWP and more. Pure: no DB access.
const { readGrid } = require('./detect');
const { toNumber } = require('./parser');
const { parseDMY, todayIST } = require('../../lib/dates');
const { clean, norm } = require('../../lib/text');

const key = (s) => String(s ?? '').toLowerCase().replace(/\s+/g, '');

// The Business Insight fields, read from their Investor List columns (same names inside Sangam).
const CORE = [
  ['MF Investment Age in NJ (Years)', 'nj_age_years'], ['MF Net Sales (FY) (₹)', 'net_sales_fy'],
  ['MF Net SIP Sales (FY) (₹)', 'net_sip_sales_fy'], ['Total Live SIP Amount (FY) (₹)', 'live_sip_fy'],
  ['Sales In TAX Plans (FY) (₹)', 'tax_sales_fy'], ['No. of Active E-Wealth Account', 'active_ewa', 'int'],
  ['MF Net Investment (₹)', 'net_investment'], ['Live SIP Amount', 'live_sip', 'num', true],
  ['Top-Up SIP Amount (₹)', 'topup_sip'], ['Latest SIP Started On', 'latest_sip_date', 'date'],
  ['Live SIP Amount in Tax Plans - ELSS (₹)', 'elss_sip'], ['Equity AUM (₹)', 'equity_aum'],
  ['Total MF AUM (₹)', 'mf_aum', 'num', true], ['Equity AUM (% of Total AUM)', 'equity_pct'],
  ['Total MF Investment (₹)', 'total_investment'], ['Total AUM - MF + PMS (₹)', 'total_aum', 'num', true],
  ['Investor XIRR - MF Total', 'xirr', 'xirr'], ['As On Date', 'xirr_as_on', 'date'],
  ['No. of Mapped Need with gap', 'needs_with_gap', 'int'], ['Total SIP Gap Amount (₹)', 'sip_gap'],
  ['Total Lumpsum Gap Amount (₹)', 'lumpsum_gap'],
];
// Fields only the Investor List has.
const EXTRA = [
  ['Age In NJ (Years)', 'nj_account_years'], ['Investor XIRR - MF Equity', 'xirr_equity', 'xirr'],
  ['Investor XIRR - MF Debt', 'xirr_debt', 'xirr'], ['Investor XIRR - MF Other', 'xirr_other', 'xirr'],
  ['Debt AUM (₹)', 'debt_aum'], ['Cash AUM (₹)', 'cash_aum'], ['Gold AUM (₹)', 'gold_aum'], ['MF SIP AUM (₹)', 'sip_aum'],
  ['PMS AUM (₹)', 'pms_aum'], ['MF SIP Gross Sales(FY) (₹)', 'sip_gross_fy'], ['MF SIP Gross Sales(CY) (₹)', 'sip_gross_cy'],
  ['MF SIP Closed /Terminated (FY) (₹)', 'sip_closed_fy'], ['MF SIP Closed /Terminated (CY) (₹)', 'sip_closed_cy'],
  ['MF Net SIP Sales (CY) (₹)', 'net_sip_sales_cy'], ['MF Gross Sales (FY) (₹)', 'gross_sales_fy'],
  ['MF Redemptions (FY) (₹)', 'redemptions_fy'], ['MF Net Sales (CY) (₹)', 'net_sales_cy'],
  ['MF Gross Sales (CY) (₹)', 'gross_sales_cy'], ['MF Redemptions(CY) (₹)', 'redemptions_cy'],
  ['NFO Gross Sales (FY) (₹)', 'nfo_sales_fy'], ['NFO Gross Sales (CY) (₹)', 'nfo_sales_cy'],
  ['Direct Equity AUM (NJ) (₹)', 'direct_equity_nj'], ['Direct Equity AUM (Non-NJ) (₹)', 'direct_equity_other'],
  ['Live SWP Count', 'swp_count'], ['Live SWP Amount (₹)', 'swp_amount'], ['Live SIP - Change in 2 Years (₹)', 'sip_change_2y'],
  ['Sales In TAX Plans (CY) (₹)', 'tax_sales_cy'], ['Gold SIP Amount (₹)', 'gold_sip'], ['No. of Live SIPs', 'live_sip_count'],
  ['No. of EWA / EMFs', 'ewa_count'],
];
const IDENT = [
  ['Partner/Employee', 'rm_code', true], ['Group', 'group_name'], ['Investor', 'name', true], ['Tag', 'tags'],
  ['Gender', 'gender'], ['Investor Mobile No.', 'mobile'], ['Investor Age (Years)', 'age_years'], ['Date of Birth', 'dob'],
  ['Anniversary Date', 'anniversary'], ['Tax Status', 'tax_status'], ['UCC', 'ucc'], ['PAN', 'pan'],
];
const EXTRA_FIELDS = EXTRA.map((e) => e[1]);

const blank = (v) => v === null || v === undefined || /^(|-|na|n\/a)$/i.test(String(v).trim());
const PAN_RE = /^[A-Z]{5}\d{4}[A-Z]$/;
// NJ fills unknown birthdays with 1 Jan 2005 for many minors; treat that placeholder as unknown.
const PLACEHOLDER_DOB = new Set(['2005-01-01', '1900-01-01']);

// "investorlist_091226123054.xlsx" → exported 09-12-2026.
function dateFromName(fileName) {
  const m = String(fileName || '').match(/(\d{2})(\d{2})(\d{2})\d{6}/);
  if (!m) return null;
  return parseDMY(`${m[1]}-${m[2]}-20${m[3]}`);
}
const fyOf = (ymd) => { const y = Number(ymd.slice(0, 4)); const s = Number(ymd.slice(5, 7)) >= 4 ? y : y - 1; return `${s}-${s + 1}`; };

function parse(buffer, fileName) {
  const errors = []; const warnings = [];
  const grid = readGrid(buffer);
  const h = grid.findIndex((r, i) => i < 5 && r && r.some((c) => key(c) === 'ucc'));
  if (h < 0) return { errors: ['Header row of the Investor List not found'], warnings, rows: [] };
  const col = {};
  grid[h].forEach((c, i) => { if (c !== null) col[key(c)] = i; });
  const need = [...CORE, ...EXTRA].map(([l, f, t, req]) => ({ label: l, field: f, type: t || 'num', required: !!req }));
  for (const n of need) if (col[key(n.label)] === undefined) (n.required ? errors : warnings).push(`Missing column: "${n.label}"`);
  for (const [l, , req] of IDENT) if (col[key(l)] === undefined) (req ? errors : warnings).push(`Missing column: "${l}"`);
  if (errors.length) return { errors, warnings, rows: [] };

  const asOn = dateFromName(fileName) || todayIST();
  if (!dateFromName(fileName)) warnings.push(`Report date not in the file name; using today (${asOn}).`);
  const rows = [];
  for (let r = h + 1; r < grid.length; r++) {
    const line = grid[r];
    if (!line || line.every((c) => blank(c))) continue;
    const excelRow = r + 1;
    const get = (label) => line[col[key(label)]];
    const out = { _row: excelRow };
    for (const n of need) {
      const raw = get(n.label);
      if (n.type === 'date') { out[n.field] = blank(raw) ? null : parseDMY(raw); continue; }
      if (n.type === 'xirr' && blank(raw)) { out[n.field] = null; continue; }
      const v = toNumber(raw);
      if (!v.ok) { errors.push(`Row ${excelRow}: "${n.label}" is not a number (${raw})`); continue; }
      out[n.field] = n.type === 'int' ? Math.round(v.value) : Math.round(v.value * 100) / 100;
    }
    // The Investor List never shows a negative net sale: a client who took out more than they put in shows 0.
    // Rebuild it from gross sales less redemptions (the Business Insight report shows the same negative figure).
    for (const [net, gross, red] of [['net_sales_fy', 'gross_sales_fy', 'redemptions_fy'], ['net_sales_cy', 'gross_sales_cy', 'redemptions_cy']]) {
      if (out[net] === 0 && out[gross] !== undefined && out[red] > out[gross]) out[net] = Math.round((out[gross] - out[red]) * 100) / 100;
    }
    // NJ shows 0 for "no return" on empty portfolios: that is unknown, not 0%.
    if (out.mf_aum <= 0) ['xirr', 'xirr_equity', 'xirr_debt', 'xirr_other'].forEach((f) => { if (out[f] === 0) out[f] = null; });
    if (out.equity_aum <= 0 && out.xirr_equity === 0) out.xirr_equity = null;
    if (!(out.debt_aum > 0) && out.xirr_debt === 0) out.xirr_debt = null;

    out.rm_code = clean(get('Partner/Employee'));
    out.name = clean(get('Investor'));
    out.group_name = clean(get('Group')) || out.name;
    if (!out.name) { errors.push(`Row ${excelRow}: investor name is blank`); continue; }
    if (!out.rm_code) { errors.push(`Row ${excelRow}: Partner/Employee is blank`); continue; }
    const tag = get('Tag'); out.tags = blank(tag) ? null : clean(tag);
    const g = get('Gender'); out.gender = blank(g) ? null : clean(g).toLowerCase();
    const ts = get('Tax Status'); out.tax_status = blank(ts) ? null : clean(ts);
    const mob = String(get('Investor Mobile No.') ?? '').replace(/\D/g, '');
    out.mobile = mob.length >= 8 ? mob : null;
    const dob = blank(get('Date of Birth')) ? null : parseDMY(get('Date of Birth'));
    out.dob = dob && !PLACEHOLDER_DOB.has(dob) ? dob : null;
    const ann = blank(get('Anniversary Date')) ? null : parseDMY(get('Anniversary Date'));
    out.anniversary = ann;
    const age = toNumber(get('Investor Age (Years)'));
    out.age_years = out.dob && age.ok && age.value > 0 ? Math.round(age.value) : null;
    out.ucc = blank(get('UCC')) ? [] : String(get('UCC')).split(',').map((s) => s.trim().replace(/\.0$/, '')).filter(Boolean);
    const pan = String(get('PAN') ?? '').trim().toUpperCase();
    out.pan = PAN_RE.test(pan) ? pan : null;
    out.base_key = `${norm(out.name)}|${norm(out.group_name)}`;
    out.rm_key = norm(out.rm_code);
    rows.push(out);
  }
  if (!rows.length) errors.push('No investor rows found');
  // UCC is NJ's own client code: the same code on two rows means a broken export.
  const seen = new Map();
  for (const r of rows) for (const u of r.ucc) {
    if (seen.has(u)) errors.push(`UCC ${u} appears on rows ${seen.get(u)} and ${r._row}`);
    else seen.set(u, r._row);
  }
  const noDob = rows.filter((r) => !r.dob).length;
  if (noDob) warnings.push(`${noDob} investor(s) have no (or a placeholder) date of birth.`);
  return { asOn, fy: fyOf(asOn), rows, errors: errors.slice(0, 200), warnings, reconciliation: [], errorCount: errors.length };
}

module.exports = { parse, EXTRA_FIELDS };
