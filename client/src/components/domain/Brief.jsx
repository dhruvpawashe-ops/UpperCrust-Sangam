// "Before you meet": the one-minute brief at the top of a client's page.
import { Sparkles } from 'lucide-react';
import { ago, fc, fdate, label, num } from '../../lib/formatters';
import { EVENTS, oppType } from '../../lib/labels';

// Mirrors src/config/business.js lists — only used to suggest the single thing to ask for.
const PMS_MIN = 50_00_000; const MIX_MIN = 25_00_000;

function theAsk(i, opps, holdings) {
  const top = [...opps].sort((a, b) => (Number(b.potential_value) || 0) - (Number(a.potential_value) || 0))[0];
  const pmsHeld = Number(i.total_aum) > Number(i.mf_aum) + 1 || holdings.some((h) => h.product_code === 'pms' && h.status === 'active');
  const sipMonth = i.latest_sip_date && new Date(i.latest_sip_date).getMonth() === new Date().getMonth() && (Date.now() - new Date(i.latest_sip_date)) > 3.15e10;
  if (sipMonth && i.live_sip > 0 && !(i.topup_sip > 0)) return `A 10% SIP step-up — their SIP anniversary is this month (+${fc(Math.round(i.live_sip / 10))}/month).`;
  if (i.mf_aum >= PMS_MIN && !pmsHeld) return `A PMS conversation — ${fc(i.mf_aum)} in mutual funds and no PMS yet.`;
  if (i.mf_aum > 0 && i.mf_aum < i.total_investment) return `Reassurance — the portfolio is ${fc(i.total_investment - i.mf_aum)} below what they invested.`;
  if (top) return `${oppType(top.type)}${top.potential_value ? ` — worth ${fc(top.potential_value)}` : ''}.`;
  if (!(i.live_sip > 0)) return 'Start a SIP — there is none running.';
  if (i.mf_aum >= MIX_MIN && i.equity_pct >= 98) return 'Review the mix — almost all of it is in equity.';
  if (!holdings.some((h) => h.category === 'protection')) return 'Ask about insurance — no policy is recorded.';
  return 'Ask about their plans for the next year and any new goals.';
}

export default function Brief({ data }) {
  const i = data.investor;
  const open = data.opportunities.filter((o) => ['open', 'in_progress'].includes(o.status));
  const latest = data.events.length ? data.events[0].as_on_date : null;
  const recent = data.events.filter((e) => e.as_on_date === latest).slice(0, 3);
  const last = data.activities[0];
  const famAum = data.household.reduce((a, m) => a + Number(m.total_aum || 0), 0);
  const within = (d) => d && (new Date(d) - Date.now()) / 864e5 <= 45 && (new Date(d) - Date.now()) / 864e5 >= -1;
  const soon = data.holdings.filter((h) => h.status === 'active')
    .map((h) => (within(h.maturity_date) ? [h, 'matures', h.maturity_date] : within(h.renewal_date) ? [h, 'renews', h.renewal_date] : null)).filter(Boolean);
  const openTickets = data.tickets.filter((t) => !['resolved', 'closed', 'cancelled'].includes(t.status)).length;
  const openTasks = data.tasks.filter((t) => t.status === 'open').length;

  return (
    <div className="brief">
      <div className="brief-ask"><Sparkles /><div><div className="brief-k">Talk about</div><div className="brief-v">{theAsk(i, open, data.holdings)}</div></div></div>
      <dl className="brief-grid">
        <div><dt>Last spoke</dt><dd>{last ? <>{ago(last.occurred_at)} — {last.subject}</> : 'Never logged'}</dd></div>
        <div><dt>Family</dt><dd>{num(data.household.length)} member{data.household.length === 1 ? '' : 's'} · {fc(famAum)}</dd></div>
        <div><dt>Since last report</dt><dd>{recent.length ? recent.map((e) => EVENTS[e.event_type]?.[0] || label(e.event_type)).join(', ') : 'No change'}</dd></div>
        <div><dt>Open with us</dt><dd>{openTickets} ticket{openTickets === 1 ? '' : 's'} · {openTasks} task{openTasks === 1 ? '' : 's'} · {open.length} action{open.length === 1 ? '' : 's'}</dd></div>
        <div><dt>Coming up</dt><dd>{soon.length ? soon.map(([h, what, d]) => `${h.provider || h.product} ${what} ${fdate(d)}`).join('; ') : 'Nothing due in 45 days'}</dd></div>
        <div><dt>Last review</dt><dd>{i.last_review_at ? fdate(i.last_review_at) : 'Never'}</dd></div>
      </dl>
    </div>
  );
}
