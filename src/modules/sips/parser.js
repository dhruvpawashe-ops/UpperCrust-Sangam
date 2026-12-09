'use strict';
// Parses NJ's "Stock Exchange Transaction Report — Purchase Transactions" (the monthly SIP / bounce report).
// One row per instalment or purchase, with status and the bank's reason when it failed. Pure: no DB access.
const { readGrid } = require('../imports/detect');
const { toNumber } = require('../imports/parser');
const { parseDMY } = require('../../lib/dates');
const { clean } = require('../../lib/text');

const key = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
const COLS = {
  trxnId: 'NJ Trxn ID', txnDate: 'Transaction Date', execDate: 'Execution Date', type: 'Trxn Type', mode: 'Payment Mode',
  investor: 'Investor', ucc: 'Client Code ( UCC )', scheme: 'Scheme', frequency: 'SIP Frequency', amount: 'Investment Amt',
  bank: 'Bank Name', status: 'Actual Status', reason: 'Reason',
};
const REQUIRED = ['trxnId', 'txnDate', 'type', 'investor', 'amount', 'status'];

// Bank and RTA reasons, grouped into what the RM should do about them.
const REASONS = [
  [/insufficient|balance/i, 'Low balance'],
  [/stp/i, 'STP source cancelled'],
  [/block|frozen|freeze|dormant|account closed/i, 'Account blocked / frozen'],
  [/kyc|aadhar|aadhaar|mismatch|email\/mobile|pan\b/i, 'KYC / details'],
  [/customer request|cancel.*request|mandate.*(revoked|cancel)/i, 'Stopped by client'],
  [/maximum investment|limit|aggregated/i, 'Investment limit'],
  [/temporary|not received|technical|timeout|refund/i, 'Payment glitch'],
];
const groupReason = (r) => (!r ? null : (REASONS.find(([re]) => re.test(r)) || [null, 'Other'])[1]);

function parse(buffer) {
  const errors = []; const warnings = [];
  const grid = readGrid(buffer);
  const h = grid.findIndex((r, i) => i < 10 && r && r.some((c) => key(c) === key(COLS.trxnId)));
  if (h < 0) return { errors: ['Header row ("NJ Trxn ID") not found'], warnings, rows: [] };
  const col = {};
  grid[h].forEach((c, i) => { if (c !== null) col[key(c)] = i; });
  for (const k of REQUIRED) if (col[key(COLS[k])] === undefined) errors.push(`Missing column: "${COLS[k]}"`);
  if (errors.length) return { errors, warnings, rows: [] };
  const get = (line, k) => (col[key(COLS[k])] === undefined ? null : line[col[key(COLS[k])]]);

  const rows = []; const seen = new Set();
  for (let r = h + 1; r < grid.length; r++) {
    const line = grid[r];
    if (!line) continue;
    const id = String(get(line, 'trxnId') ?? '').trim();
    if (!/^\d+$/.test(id)) continue; // footer notes ("1. Switch In …") and blank lines
    const excelRow = r + 1;
    if (seen.has(id)) { errors.push(`Row ${excelRow}: transaction ${id} appears twice`); continue; }
    seen.add(id);
    const txnDate = parseDMY(get(line, 'txnDate'));
    if (!txnDate) { errors.push(`Row ${excelRow}: transaction date is not a date`); continue; }
    const amt = toNumber(get(line, 'amount'));
    if (!amt.ok) { errors.push(`Row ${excelRow}: amount is not a number`); continue; }
    const status = /process/i.test(String(get(line, 'status'))) ? 'processed' : 'cancelled';
    const type = clean(get(line, 'type'));
    const rawReason = clean(get(line, 'reason'));
    const reason = rawReason && rawReason !== '-' ? rawReason : null;
    const freq = clean(get(line, 'frequency'));
    const bank = clean(get(line, 'bank'));
    rows.push({
      nj_trxn_id: id, txn_date: txnDate, exec_date: parseDMY(get(line, 'execDate')), trxn_type: type,
      is_sip: /\(SIP\)/i.test(type), payment_mode: clean(get(line, 'mode')) || null,
      investor_name: clean(get(line, 'investor')), ucc: String(get(line, 'ucc') ?? '').trim().replace(/\.0$/, '') || null,
      scheme: clean(get(line, 'scheme')) || null, frequency: freq && freq !== '-' ? freq[0] + freq.slice(1).toLowerCase() : null,
      amount: Math.round(amt.value * 100) / 100, bank: bank && bank !== '-' ? bank : null, status,
      reason: status === 'cancelled' ? reason : null, reason_group: status === 'cancelled' ? groupReason(reason) || 'Other' : null,
    });
  }
  if (!rows.length) errors.push('No transactions found');
  const dates = rows.map((x) => x.txn_date).sort();
  return { rows, errors: errors.slice(0, 200), warnings, from: dates[0] || null, to: dates.at(-1) || null };
}

module.exports = { parse, groupReason };
