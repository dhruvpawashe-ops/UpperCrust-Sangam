// Indian number formatting: ₹ with lakh/crore grouping.
const nf0 = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });
const nf2 = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2, minimumFractionDigits: 2 });

export const inr = (n) => (n === null || n === undefined ? '—' : `₹${nf0.format(Math.round(n))}`);
export function cr(n, digits = 2) {
  if (n === null || n === undefined) return '—';
  const a = Math.abs(n);
  if (a >= 1e7) return `₹${(n / 1e7).toFixed(digits)} Cr`;
  if (a >= 1e5) return `₹${(n / 1e5).toFixed(digits)} L`;
  return inr(n);
}
export const num = (n) => (n === null || n === undefined ? '—' : nf0.format(n));
export const pct = (n) => (n === null || n === undefined ? '—' : `${nf2.format(n)}%`);
export const signed = (n, f = cr) => (n > 0 ? `+${f(n)}` : f(n));

const dFmt = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
const dtFmt = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });
export const date = (s) => (s ? dFmt.format(new Date(s.length === 10 ? `${s}T00:00:00+05:30` : s)) : '—');
export const dateTime = (s) => (s ? dtFmt.format(new Date(s)) : '—');

export function ago(s) {
  if (!s) return 'never';
  const m = Math.round((Date.now() - new Date(s)) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  return d < 60 ? `${d} days ago` : date(s);
}

export function dueIn(s) {
  const h = (new Date(s) - Date.now()) / 3600000;
  if (h < 0) return { text: `${Math.round(-h) < 48 ? `${Math.round(-h)} h` : `${Math.round(-h / 24)} days`} overdue`, cls: 'neg' };
  return { text: h < 48 ? `due in ${Math.round(h)} h` : `due ${date(s)}`, cls: h < 8 ? 'neg' : '' };
}

export const label = (s) => String(s ?? '').replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());

// datetime-local input value in IST
export function localInput(d = new Date()) {
  const ist = new Date(d.getTime() + 5.5 * 3600000);
  return ist.toISOString().slice(0, 16);
}
export const fromLocalInput = (v) => (v ? new Date(`${v}:00+05:30`).toISOString() : undefined);

const ROLE_NAMES = { admin: 'Admin', head: 'Business head', management: 'Management', branch_manager: 'Branch manager', rm: 'Relationship manager',
  ops_manager: 'Operations manager', ops_executive: 'Operations executive' };
export const roleName = (r) => ROLE_NAMES[r] || label(r);

// Indian FY quarter codes (mirror of server lib/dates.js): FY27-Q3 = Oct–Dec 2026.
export function fyQuarterCode(d = new Date()) {
  const ist = new Date(d.getTime() + 5.5 * 3600e3);
  const y = ist.getUTCFullYear(); const m = ist.getUTCMonth() + 1;
  const fyEnd = m >= 4 ? y + 1 : y;
  const q = m >= 4 ? Math.floor((m - 4) / 3) + 1 : 4;
  return `FY${String(fyEnd).slice(2)}-Q${q}`;
}
export function recentQuarters(n = 4) {
  const out = []; let code = fyQuarterCode();
  for (let i = 0; i < n; i++) {
    out.push(code);
    let [, fy, q] = /^FY(\d{2})-Q(\d)$/.exec(code).map(Number);
    q -= 1; if (q === 0) { q = 4; fy -= 1; }
    code = `FY${String(fy).padStart(2, '0')}-Q${q}`;
  }
  return out;
}
export const MODES = { in_person_office: 'In person — our office', in_person_client: 'In person — client\'s place', video: 'Video call', phone: 'Phone call' };
