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
  [/maximum investment|limit|aggregated|amount exceeds/i, 'Investment limit'],
  [/kyc|aadhar|aadhaar|mismatch|email\/mobile|pan\b/i, 'KYC / details'],
  [/customer request|cancel.*request|mandate.*(revoked|cancel)/i, 'Stopped by client'],
  [/temporary|not received|technical|timeout|refund/i, 'Payment glitch'],
];
// Only a debit the report marks as processed or as failed counts. Anything else ("Pending", "Submitted",
// "Under process" — usually in a report pulled mid-month) is not yet a bounce and is left out.
// "Actual Status" is the final word; "Trxn Status" is only used when Actual Status is blank.
const FAILED = /cancel|reject|fail|bounce|return/i;
const DONE = /^\s*processed\s*$|allot|success/i;
const statusOf = (actual, trxn) => {
  const a = String(actual ?? '').trim();
  const t = a && a !== '-' ? a : String(trxn ?? '');
  if (FAILED.test(t)) return 'cancelled';
  if (DONE.test(t)) return 'processed';
  return 'pending';
};
// Reason column: NJ calls it "Reason"; other layouts use "Remarks" or "Rejection reason".
const REASON_HEADERS = ['Reason', 'Rejection Reason', 'Reject Reason', 'Failure Reason', 'Bounce Reason', 'Cancellation Reason', 'Status Remarks', 'Remarks', 'Remark'];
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
  const reasonCol = REASON_HEADERS.map((x) => col[key(x)]).find((i) => i !== undefined)
    ?? Object.entries(col).find(([k]) => /reason|remark/.test(k))?.[1];
  const trxnStatusCol = col[key('Trxn Status')];
  const get = (line, k) => {
    if (k === 'reason') return reasonCol === undefined ? null : line[reasonCol];
    return col[key(COLS[k])] === undefined ? null : line[col[key(COLS[k])]];
  };
  let pending = 0; let repeats = 0;

  const rows = []; const seen = new Set();
  for (let r = h + 1; r < grid.length; r++) {
    const line = grid[r];
    if (!line) continue;
    const id = String(get(line, 'trxnId') ?? '').trim();
    if (!/^\d+$/.test(id)) continue; // footer notes ("1. Switch In …") and blank lines
    const excelRow = r + 1;
    if (seen.has(id)) { repeats += 1; continue; } // NJ sometimes lists a transaction twice: keep the first
    seen.add(id);
    const txnDate = parseDMY(get(line, 'txnDate'));
    if (!txnDate) { errors.push(`Row ${excelRow}: transaction date is not a date`); continue; }
    const amt = toNumber(get(line, 'amount'));
    if (!amt.ok) { errors.push(`Row ${excelRow}: amount is not a number`); continue; }
    const status = statusOf(get(line, 'status'), trxnStatusCol === undefined ? null : line[trxnStatusCol]);
    if (status === 'pending') { pending += 1; continue; }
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
  if (pending && rows.length) warnings.push(`${pending} transaction${pending === 1 ? ' is' : 's are'} still pending in this report — not counted as bounced or processed.`);
  if (repeats) warnings.push(`${repeats} transaction${repeats === 1 ? ' was' : 's were'} listed twice in the file — counted once.`);
  if (!rows.length) {
    errors.push(pending
      ? `All ${pending} transactions in this report are still pending, so there is nothing to load yet. Download the report again from NJ once the debits show as processed or bounced (usually 2–3 days after the debit date).`
      : 'No transactions found. Check that this is the NJ SIP report (sipbounce_….xls) with the transaction rows in it.');
  }
  const dates = rows.map((x) => x.txn_date).sort();
  return { rows, errors: errors.slice(0, 200), warnings, from: dates[0] || null, to: dates.at(-1) || null };
}

module.exports = { parse, groupReason };
