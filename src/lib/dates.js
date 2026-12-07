'use strict';
// IST-aware date helpers. All "business dates" are YYYY-MM-DD strings.
const TZ = 'Asia/Kolkata';
const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });

const todayIST = (d = new Date()) => fmt.format(d);

// "02-12-2026" → "2026-12-02"; returns null for "-", blanks or invalid dates.
function parseDMY(v) {
  if (v === null || v === undefined) return null;
  if (v instanceof Date && !isNaN(v)) return fmt.format(v);
  const m = String(v).trim().match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (!m) return null;
  const [, d, mo, y] = m.map(Number);
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

const addDays = (ymd, n) => {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

const monthStart = (ymd) => `${ymd.slice(0, 7)}-01`;
const monthsBetween = (a, b) => {
  const [ya, ma] = a.split('-').map(Number);
  const [yb, mb] = b.split('-').map(Number);
  return (yb - ya) * 12 + (mb - ma);
};
// Indian FY start for a date: April 1
const fyStart = (ymd) => {
  const [y, m] = ymd.split('-').map(Number);
  return `${m >= 4 ? y : y - 1}-04-01`;
};

module.exports = { todayIST, parseDMY, addDays, monthStart, monthsBetween, fyStart, TZ };

// Indian FY quarters: Q1 Apr–Jun, Q2 Jul–Sep, Q3 Oct–Dec, Q4 Jan–Mar. Code: FY27-Q3 (FY 2026-27).
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function fyQuarter(ymd) {
  const [y, m] = ymd.split('-').map(Number);
  const fyEnd = m >= 4 ? y + 1 : y;
  const q = m >= 4 ? Math.floor((m - 4) / 3) + 1 : 4;
  return quarterFromCode(`FY${String(fyEnd).slice(2)}-Q${q}`);
}
function quarterFromCode(code) {
  const mt = /^FY(\d{2})-Q([1-4])$/.exec(code || '');
  if (!mt) return null;
  const fyEnd = 2000 + Number(mt[1]); const q = Number(mt[2]);
  const startMonth = [4, 7, 10, 1][q - 1];
  const year = q === 4 ? fyEnd : fyEnd - 1;
  const start = `${year}-${String(startMonth).padStart(2, '0')}-01`;
  const endD = new Date(Date.UTC(year, startMonth - 1 + 3, 0));
  const end = endD.toISOString().slice(0, 10);
  return { code, start, end, label: `Q${q} FY${fyEnd - 1}-${String(fyEnd).slice(2)} (${MONTHS[startMonth - 1]}–${MONTHS[startMonth + 1]} ${year})` };
}
const prevQuarter = (code) => fyQuarter(addDays(quarterFromCode(code).start, -1)).code;

module.exports.fyQuarter = fyQuarter;
module.exports.quarterFromCode = quarterFromCode;
module.exports.prevQuarter = prevQuarter;

const monthEnd = (ymd) => {
  const d = new Date(`${ymd.slice(0, 7)}-01T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + 1); d.setUTCDate(0);
  return d.toISOString().slice(0, 10);
};
module.exports.monthEnd = monthEnd;
