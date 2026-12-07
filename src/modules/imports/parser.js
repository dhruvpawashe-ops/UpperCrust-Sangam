'use strict';
// Parses + self-validates the NJ Business Insight Report. Pure: no DB access.
const XLSX = require('xlsx');
const { FIELDS, key } = require('./fields');
const { parseDMY } = require('../../lib/dates');
const { clean, norm } = require('../../lib/text');

const FY_RE = /^\d{4}-\d{4}$/;
const ASON_RE = /AS\s*ON\s*(\d{2}-\d{2}-\d{4})/i;

function toNumber(v) {
  if (v === null || v === undefined || v === '') return { ok: true, value: 0 };
  if (typeof v === 'number') return Number.isFinite(v) ? { ok: true, value: v } : { ok: false };
  const s = String(v).replace(/[,₹\s']/g, '');
  if (s === '' || s === '-') return { ok: true, value: 0 };
  const n = Number(s);
  return Number.isFinite(n) ? { ok: true, value: n } : { ok: false };
}

function readGrid(buffer) {
  let wb;
  try { wb = XLSX.read(buffer, { type: 'buffer', cellDates: false }); }
  catch { throw new Error('File could not be read as an Excel workbook'); }
  if (!wb.SheetNames.length) throw new Error('Workbook has no sheets');
  return XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: null, blankrows: false });
}

function parse(buffer) {
  const errors = [];
  const warnings = [];
  const grid = readGrid(buffer);

  const title = grid.slice(0, 5).flat().find((c) => typeof c === 'string' && /Business Insight Report/i.test(c));
  if (!title) errors.push('This does not look like an NJ "Business Insight Report". Check the file.');

  const h = grid.findIndex((r, i) => i < 15 && r && norm(r[0]).replace(/\s/g, '') === 'sr.no');
  if (h < 0) return { errors: [...errors, 'Header row ("Sr.No.") not found'], warnings, rows: [] };

  // Build per-column deepest label from the 3 header rows.
  const hdr = [grid[h] || [], grid[h + 1] || [], grid[h + 2] || []];
  const width = Math.max(...hdr.map((r) => r.length));
  let asOn = null; let fy = null;
  const colOf = {};
  for (let c = 0; c < width; c++) {
    const labels = hdr.map((r) => (r[c] === null || r[c] === undefined ? null : clean(r[c])));
    for (const l of labels) {
      if (!l) continue;
      const m = l.match(ASON_RE); if (m) asOn = parseDMY(m[1]);
      if (FY_RE.test(l)) fy = l;
    }
    const deepest = [...labels].reverse().find((l) => l && !FY_RE.test(l) && !ASON_RE.test(l));
    if (!deepest) continue;
    const spec = FIELDS.find((f) => f.key === key(deepest));
    if (spec) {
      if (colOf[spec.field] !== undefined) errors.push(`Column "${spec.label}" appears twice`);
      colOf[spec.field] = c;
    } else if (c > 0) {
      warnings.push(`Unknown column ignored: "${deepest}"`);
    }
  }
  for (const f of FIELDS) {
    if (colOf[f.field] === undefined) (f.required ? errors : warnings).push(`Missing column: "${f.label}"`);
  }
  if (!asOn) errors.push('Report date ("AS ON dd-mm-yyyy") not found in the header');
  if (errors.length) return { errors, warnings, rows: [] };

  // Data rows run until the first row whose Sr.No. is not an integer (Total / Grand Total).
  const rows = [];
  let r = h + 3;
  for (; r < grid.length; r++) {
    const line = grid[r];
    const sr = toNumber(line?.[colOf.sr]);
    if (!line || !sr.ok || !Number.isInteger(sr.value) || sr.value <= 0 || line[colOf.sr] === null) break;
    const excelRow = r + 1;
    const out = { _row: excelRow };
    for (const f of FIELDS) {
      const c = colOf[f.field];
      const raw = c === undefined ? null : line[c];
      if (f.type === 'text') out[f.field] = clean(raw);
      else if (f.type === 'date') out[f.field] = parseDMY(raw);
      else if (f.nullable && (raw === null || /^(|-|na|n\/a)$/i.test(String(raw).trim()))) out[f.field] = null;
      else {
        const n = toNumber(raw);
        if (!n.ok) { errors.push(`Row ${excelRow}: "${f.label}" is not a number (${raw})`); continue; }
        out[f.field] = f.type === 'int' ? Math.round(n.value) : Math.round(n.value * 100) / 100;
      }
    }
    if (!out.name) errors.push(`Row ${excelRow}: investor name is blank`);
    if (!out.rm_code) errors.push(`Row ${excelRow}: Partner/Employee is blank`);
    if (!out.group_name) out.group_name = out.name;
    rows.push(out);
  }
  if (!rows.length) errors.push('No investor rows found');

  // Sr.No. must be 1..n with no gaps — catches truncated / edited files.
  rows.forEach((row, i) => {
    if (row.sr !== i + 1) errors.push(`Row ${row._row}: Sr.No. ${row.sr} out of sequence (expected ${i + 1})`);
  });

  // Reconcile every summable column against the report's own Total row.
  const totalLine = grid.slice(r, r + 3).find((l) => l && /total/i.test(String(l[colOf.sr] ?? '')));
  const reconciliation = [];
  if (!totalLine) {
    warnings.push('Total row not found — column totals could not be reconciled');
  } else {
    for (const f of FIELDS.filter((x) => x.sum && colOf[x.field] !== undefined)) {
      const t = totalLine[colOf[f.field]];
      if (t === null || t === undefined || t === '') continue;
      const reported = toNumber(t);
      if (!reported.ok) continue;
      const computed = rows.reduce((s, x) => s + (x[f.field] || 0), 0);
      const diff = Math.abs(computed - reported.value);
      const ok = diff <= Math.max(1, rows.length * 0.01);
      reconciliation.push({ field: f.field, label: f.label, reported: reported.value, computed: Math.round(computed * 100) / 100, ok });
      if (!ok) errors.push(`Total mismatch in "${f.label}": file total ${reported.value}, rows add up to ${computed.toFixed(2)}`);
    }
  }

  for (const row of rows) {
    row.base_key = `${norm(row.name)}|${norm(row.group_name)}`;
    row.rm_key = norm(row.rm_code);
  }
  return { asOn, fy, rows, errors: errors.slice(0, 200), warnings, reconciliation, errorCount: errors.length };
}

module.exports = { parse, toNumber };
