// Periods the Transactions page offers, and month labels for its charts.
import { todayIST } from '../../lib/formatters';

const ymd = (d) => d.toISOString().slice(0, 10);
export function presets() {
  const t = todayIST(); const d = new Date(`${t}T12:00:00Z`);
  const m0 = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
  const p0 = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 1, 1)); const p1 = new Date(m0.getTime() - 864e5);
  const fy = d.getUTCMonth() >= 3 ? d.getUTCFullYear() : d.getUTCFullYear() - 1;
  return {
    month: [ymd(m0), t], last: [ymd(p0), ymd(p1)], q: [ymd(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 2, 1))), t],
    fy: [`${fy}-04-01`, t], y: [ymd(new Date(Date.UTC(d.getUTCFullYear() - 1, d.getUTCMonth() + 1, 1))), t], all: [undefined, undefined],
  };
}
export const RANGES = [['month', 'This month'], ['last', 'Last month'], ['q', '3 months'], ['fy', 'This FY'], ['y', '12 months'], ['all', 'All loaded']];
export const monthLabel = (m) => new Date(`${m}-01T00:00:00Z`).toLocaleString('en-IN', { month: 'short', year: '2-digit', timeZone: 'UTC' });
