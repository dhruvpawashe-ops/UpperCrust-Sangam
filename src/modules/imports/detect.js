'use strict';
// Tells the NJ reports apart from their first rows, so one upload box takes any of them.
const XLSX = require('xlsx');

function workbook(buffer, rows) {
  let wb;
  try { wb = XLSX.read(buffer, { type: 'buffer', cellDates: false, sheetRows: rows }); }
  catch { throw new Error('File could not be read as an Excel workbook'); }
  if (!wb.SheetNames.length) throw new Error('Workbook has no sheets');
  return wb;
}
const gridOf = (ws) => XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null, blankrows: false });

// The first sheet, as rows of cells.
function readGrid(buffer, rows) {
  const wb = workbook(buffer, rows);
  return gridOf(wb.Sheets[wb.SheetNames[0]]);
}

// Every sheet, for reports NJ splits across sheets (the transaction report: purchases, then redemptions).
function readGrids(buffer) {
  const wb = workbook(buffer);
  return wb.SheetNames.map((name) => ({ name, grid: gridOf(wb.Sheets[name]) }));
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

module.exports = { detect, readGrid, readGrids };
