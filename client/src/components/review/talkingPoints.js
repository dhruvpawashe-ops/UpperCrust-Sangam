// Turns an RM's numbers into a meeting agenda: where they lead the team, where they trail, and actions worth agreeing.
import { fc, num, pct } from '../../lib/formatters';
import { MEASURES, rankOn } from '../../lib/measures';

const TOP = 0.25;
const LOW = 0.75;

// Rank on every leaderboard measure, best first.
export function standings(pack) {
  const rows = pack.leaderboard.rows;
  return MEASURES.map(([key, label, fmt, group, lower]) => {
    const me = rows.find((r) => r.id === pack.rm.id);
    return { key, label, fmt, group, lower, value: me?.[key] ?? null, ...rankOn(rows, key, pack.rm.id) };
  }).filter((s) => s.rank);
}

export function strengthsAndConcerns(pack) {
  const s = standings(pack);
  const strengths = s.filter((x) => x.pctile !== null && x.pctile <= TOP && x.value !== x.avg).sort((a, b) => a.pctile - b.pctile);
  const concerns = s.filter((x) => x.pctile !== null && x.pctile >= LOW).sort((a, b) => b.pctile - a.pctile);
  return { strengths, concerns };
}

const line = (x) => `${x.label}: ${x.fmt(x.value)} — #${x.rank} of ${x.of} (team average ${x.fmt(x.avg)})`;

export function draftNotes(pack) {
  const { strengths, concerns } = strengthsAndConcerns(pack);
  return {
    strengths: strengths.slice(0, 6).map(line).join('\n'),
    concerns: concerns.slice(0, 6).map(line).join('\n'),
  };
}

const plusDays = (n) => new Date(Date.now() + (n * 86400e3) + 5.5 * 3600e3).toISOString().slice(0, 10);

// Actions the leader can tick to agree in the meeting. Only ones the numbers actually support.
export function suggestedActions(pack) {
  const out = [];
  const q = pack.quiet;
  if (q.count > 0) out.push({ title: `Call the ${Math.min(q.count, 10)} biggest clients not spoken to in 90 days (${fc(q.aum)} quiet in all)`, dueOn: plusDays(14), priority: 'high' });
  const b = pack.sips.bounceCount;
  if (b > 0) out.push({ title: `Follow up all ${num(b)} bounced SIP clients and log the outcome`, dueOn: plusDays(7), priority: 'high' });
  const c = pack.sips.closedCount;
  if (c > 0) out.push({ title: `Win back SIPs from clients who stopped this FY (${num(c)} clients)`, dueOn: plusDays(30), priority: 'medium' });
  const a = pack.attention;
  if (a.stepup?.n) out.push({ title: `Pitch step-ups to ${num(a.stepup.n)} clients on their SIP anniversary`, dueOn: plusDays(21), priority: 'medium' });
  if (a.pms?.n) out.push({ title: `Shortlist 5 PMS prospects from ${num(a.pms.n)} eligible clients and set meetings`, dueOn: plusDays(30), priority: 'medium' });
  if (a.family?.n) out.push({ title: `Open accounts for family members (${num(a.family.n)} gaps)`, dueOn: plusDays(30), priority: 'low' });
  if (pack.work.tasks.overdue) out.push({ title: `Clear ${num(pack.work.tasks.overdue)} overdue tasks`, dueOn: plusDays(3), priority: 'high' });
  if (pack.work.tickets.overdue) out.push({ title: `Close ${num(pack.work.tickets.overdue)} overdue tickets`, dueOn: plusDays(3), priority: 'high' });
  const contact = pack.score?.parts?.find((p) => p.key === 'contact');
  if (contact && contact.value < 50) out.push({ title: `Raise contact reach from ${pct(contact.value, 0)} — log every call and meeting in Sangam`, dueOn: plusDays(30), priority: 'medium' });
  return out;
}

// What moved since the last meeting's snapshot.
export function sinceLast(pack) {
  const last = pack.history?.[0];
  if (!last?.snapshot) return null;
  const t = pack.book?.totals || {};
  const me = pack.leaderboard.rows.find((r) => r.id === pack.rm.id) || {};
  const now = { aum: t.aum, live_sip: t.live_sip, clients: t.clients, sip_clients: t.sip_clients, score: pack.score?.score,
    net_sip_fy: me.net_sip_fy, bounce_rate: me.bounce_rate, quiet: pack.quiet.count, overdue_tasks: pack.work.tasks.overdue };
  const d = {};
  for (const k of Object.keys(now)) {
    const was = last.snapshot[k];
    d[k] = was == null || now[k] == null ? null : Number(now[k]) - Number(was);
  }
  return { on: last.held_on, d, was: last.snapshot };
}
