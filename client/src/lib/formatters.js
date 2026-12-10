// Number/date formatting — same conventions as Saarthi (fc = crore/lakh currency).
export function fc(n) {
  if (n === null || n === undefined) return '—';
  n = Number(n) || 0;
  if (Math.abs(n) >= 1e7) return `₹${(n / 1e7).toFixed(2)} Cr`;
  if (Math.abs(n) >= 1e5) return `₹${(n / 1e5).toFixed(2)} L`;
  return `₹${Math.round(n).toLocaleString('en-IN')}`;
}
export const inr = (n) => (n === null || n === undefined ? '—' : `₹${Math.round(Number(n)).toLocaleString('en-IN')}`);
export const num = (n) => (n === null || n === undefined ? '—' : Number(n).toLocaleString('en-IN', { maximumFractionDigits: 1 }));
export const pct = (n, d = 2) => (n === null || n === undefined ? '—' : `${Number(n).toFixed(d)}%`);
export const cr = (n) => (Number(n) || 0) / 1e7;

const DF = new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
const DTF = new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' });
const parse = (s) => new Date(String(s).length === 10 ? `${s}T00:00:00+05:30` : s);
export const fdate = (s) => (s ? DF.format(parse(s)) : '—');
export const fdt = (s) => (s ? DTF.format(parse(s)) : '—');

export function ago(s) {
  if (!s) return 'never';
  const m = Math.round((Date.now() - new Date(s)) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.round(h / 24);
  return d < 60 ? `${d}d ago` : fdate(s);
}

export function dueIn(s) {
  const h = (new Date(s) - Date.now()) / 3600000;
  if (h < 0) return { text: `${-h < 48 ? `${Math.round(-h)}h` : `${Math.round(-h / 24)}d`} overdue`, tone: 'neg' };
  return { text: h < 48 ? `due in ${Math.round(h)}h` : `due ${fdate(s)}`, tone: h < 8 ? 'amb' : '' };
}

export const label = (s) => String(s ?? '').replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());

const ROLE = { admin: 'Admin', head: 'Business head', management: 'Management', branch_manager: 'Branch manager',
  senior_rm: 'Senior relationship manager', rm: 'Relationship manager', ops_manager: 'Operations manager', ops_executive: 'Operations executive' };
export const roleName = (r) => ROLE[r] || label(r);
export const ROLES = Object.keys(ROLE);
// People who hold a client book (shown on leaderboards, targets, SIP and growth views).
export const SALES_ROLES = ['rm', 'senior_rm', 'branch_manager'];

export const todayIST = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
export const toLocalInput = (d = new Date()) => new Date(d.getTime() + 5.5 * 3600e3).toISOString().slice(0, 16);
export const fromLocalInput = (v) => (v ? new Date(`${v}:00+05:30`).toISOString() : undefined);

// Indian FY quarters (mirror of server lib/dates.js): FY27-Q3 = Oct–Dec 2026.
function fyQuarterCode(d = new Date()) {
  const ist = new Date(d.getTime() + 5.5 * 3600e3);
  const y = ist.getUTCFullYear(); const m = ist.getUTCMonth() + 1;
  return `FY${String(m >= 4 ? y + 1 : y).slice(2)}-Q${m >= 4 ? Math.floor((m - 4) / 3) + 1 : 4}`;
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

export const MODES = { in_person_office: 'In person — our office', in_person_client: "In person — client's place", video: 'Video call', phone: 'Phone call' };
export const TIER_ORDER = ['platinum', 'gold', 'silver', 'bronze', 'dormant'];
