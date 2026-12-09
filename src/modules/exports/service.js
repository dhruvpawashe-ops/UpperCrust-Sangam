'use strict';
// Excel export of whatever table a person is looking at. The browser sends only rows it was already allowed to see
// (every list API is scoped to the user), so an RM can only ever export their own clients. Every export is audited.
const XLSX = require('xlsx');
const db = require('../../db/pool');
const { audit } = require('../../lib/audit');

const MAX_ROWS = 20000;
const SENSITIVE = /mobile|phone|pan|email/i;
const safeName = (s) => String(s || 'Sangam export').replace(/[^\p{L}\p{N} _.-]/gu, '').trim().slice(0, 60) || 'Sangam export';

// Excel treats text starting with = + - @ as a formula; prefix it so a client name can never run as one.
const cell = (v) => {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number' || typeof v === 'boolean') return v;
  const s = String(v);
  return /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
};

async function build({ name, columns, rows }, ctx) {
  const data = rows.slice(0, MAX_ROWS).map((r) => columns.map((_, k) => cell(r[k])));
  const ws = XLSX.utils.aoa_to_sheet([columns, ...data]);
  ws['!cols'] = columns.map((c, k) => ({ wch: Math.min(48, Math.max(String(c).length, ...data.slice(0, 200).map((r) => String(r[k]).length)) + 2) }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, safeName(name).slice(0, 31));
  const file = `${safeName(name)} ${new Date().toISOString().slice(0, 10)}.xlsx`;
  await audit(db, { ...ctx, action: 'export', entity: 'export', entityId: null,
    after: { name: safeName(name), rows: data.length, columns, sensitive: columns.filter((c) => SENSITIVE.test(c)) } });
  return { file, buffer: XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) };
}

module.exports = { build, MAX_ROWS };
