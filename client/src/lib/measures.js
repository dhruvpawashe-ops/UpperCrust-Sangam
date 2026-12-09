// Every RM measure Sangam ranks on — shared by the leaderboard, the admin cockpit and the RM review meeting.
import { fc, num, pct } from './formatters';

const pctF = (v) => pct(v, 1);
// [key, label, format, group, lowerIsBetter]
export const MEASURES = [
  ['aum', 'Book (AUM)', fc, 'Book'], ['live_sip', 'Live SIP', fc, 'Book'], ['sip_clients', 'SIP clients', num, 'Book'],
  ['gain', 'Unrealised gain', fc, 'Book'], ['pms_clients', 'PMS clients', num, 'Book'], ['pms_aum', 'PMS AUM', fc, 'Book'], ['xirr', 'Client returns (XIRR)', pctF, 'Book'], ['clients', 'Clients', num, 'Book'],
  ['sips_started_fy', 'SIPs started this FY', num, 'Growth'], ['sip_added_fy', 'SIP amount started this FY', fc, 'Growth'],
  ['sips_started_90', 'SIPs started (90 days)', num, 'Growth'], ['new_clients_fy', 'New clients this FY', num, 'Growth'],
  ['fy_net_sales', 'Net sales (report FY)', fc, 'Sales'], ['fy_lumpsum', 'Lumpsum (report FY)', fc, 'Sales'],
  ['fy_sip_inflow', 'Live SIP amount (report FY)', fc, 'Sales'], ['fy_tax_sales', 'ELSS sales (report FY)', fc, 'Sales'],
  ['q_coverage', 'Quarterly reviews done %', (v) => pct(v, 0), 'Effort'], ['calls_30', 'Calls & meetings (30 days)', num, 'Effort'],
  ['won_30', 'Suggestions won (30 days)', num, 'Effort'],
  ['net_sip_fy', 'Net SIP growth this FY (new − closed)', fc, 'SIPs'], ['sip_closed_fy', 'SIPs closed this FY', fc, 'SIPs', true],
  ['bounce_rate', 'SIP bounce rate (last report)', (v) => pct(v, 2), 'SIPs', true], ['sip_change_2y', 'Live SIP change in 2 years', fc, 'SIPs'],
  ['sip_share', 'SIP share of AUM', pctF, 'SIPs'], ['sips_per_client', 'SIPs per SIP client', (v) => (v == null ? '—' : Number(v).toFixed(1)), 'SIPs'],
  ['redemption_ratio', 'Redemptions as % of sales (FY)', pctF, 'Sales', true],
  ['activation', 'Clients with money (% of list)', pctF, 'Book'], ['non_equity_share', 'Debt, gold and cash share', pctF, 'Book'],
  ['data_complete', 'Clients with mobile, birthday and PAN', pctF, 'Effort'],
];
export const GROUPS = ['Book', 'Growth', 'SIPs', 'Sales', 'Effort'];
// Rates and averages can't be added up, so they get no "share of the firm" donut.
export const RATIOS = new Set(['xirr', 'q_coverage', 'bounce_rate', 'sip_share', 'sips_per_client', 'redemption_ratio', 'activation', 'non_equity_share', 'data_complete']);


export const measure = (key) => MEASURES.find((m) => m[0] === key);

// Rank of one RM on a measure among all RMs with a figure (1 = best; equal figures share a rank).
// Lower-is-better measures rank the smallest first. When everyone has the same figure nobody leads or trails.
export function rankOn(rows, key, userId) {
  const [, , , , lower] = measure(key) || [];
  const have = rows.filter((r) => r[key] !== null && r[key] !== undefined && Number.isFinite(Number(r[key])));
  const vals = have.map((r) => Number(r[key]));
  const avg = vals.length ? vals.reduce((x, y) => x + y, 0) / vals.length : null;
  const me = have.find((r) => r.id === userId);
  const better = (a, b) => (lower ? a < b : a > b);
  const best = have.reduce((b, r) => (!b || better(Number(r[key]), Number(b[key])) ? r : b), null);
  if (!me) return { rank: null, of: have.length, best, avg, pctile: null };
  const v = Number(me[key]);
  const rank = 1 + vals.filter((x) => better(x, v)).length;
  const flat = vals.every((x) => x === vals[0]);
  // 0 = best, 1 = worst — used for colouring and for picking strengths and concerns.
  return { rank, of: have.length, best, avg, pctile: flat || have.length < 2 ? null : (rank - 1) / (have.length - 1) };
}
