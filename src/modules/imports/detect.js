'use strict';
// Tells the NJ reports apart from their first rows, so one upload box takes any of them.
const XLSX = require('xlsx');

function readGrid(buffer, rows) {
  let wb;
  try { wb = XLSX.read(buffer, { type: 'buffer', cellDates: false, sheetRows: rows }); }
  catch { throw new Error('File could not be read as an Excel workbook'); }
  if (!wb.SheetNames.length) throw new Error('Workbook has no sheets');
  return XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: null, blankrows: false });
}

const flat = (grid) => grid.flat().filter((c) => typeof c === 'string').map((c) => c.toLowerCase());

function detect(buffer) {
  const cells = flat(readGrid(buffer, 8));
  if (cells.some((c) => c.includes('business insight report'))) return 'business_insight';
  if (cells.some((c) => c.includes('processed transaction detail report'))) return 'txn_report';
  if (cells.includes('nj trxn id') || cells.some((c) => c.includes('stock exchange transaction'))) return 'sip_report';
  if (cells.includes('ucc') && cells.includes('investor') && cells.includes('partner/employee')) return 'investor_list';
  return null;
}

module.exports = { detect, readGrid };
