import { get } from '../api.js';
import { html, mount } from '../ui/dom.js';
import { cr, num, ago } from '../ui/format.js';
import { table, progress } from '../ui/components.js';

export async function render(el) {
  const [lb, conc] = await Promise.all([get('/api/analytics/leaderboard'), get('/api/analytics/concentration')]);
  const totalAum = lb.rows.reduce((s, r) => s + r.aum, 0) + lb.unassigned.aum;
  mount(el, html`<div class="head"><div><h1>Team scorecard</h1>
    <p class="lede">Book size shows what each RM manages. Discipline shows whether they are working it: interactions in the last 30 days, clients met this quarter (against how far into the quarter we are), Platinum/Gold review coverage, and how many actions are overdue or untouched.</p></div></div>
    ${lb.unassigned.investors ? html`<div class="notice">${num(lb.unassigned.investors)} investors (${cr(lb.unassigned.aum)}) have no RM. Map their NJ codes in <a href="#/admin">Team & settings</a>.</div>` : ''}
    <div class="panel flush" style="margin-bottom:18px">${table([
      { label: 'RM', render: (r) => html`<strong>${r.full_name}</strong><div class="small muted">${r.branch || ''}</div>` },
      { label: 'Clients', cls: 'r', render: (r) => num(r.investors) },
      { label: 'AUM', cls: 'r', render: (r) => html`${cr(r.aum)}<div class="small muted">${totalAum ? Math.round((100 * r.aum) / totalAum) : 0}% of firm</div>` },
      { label: 'SIP / month', cls: 'r', render: (r) => cr(r.sip) },
      { label: 'Net sales FY', cls: 'r', render: (r) => html`<span class="${r.net_sales_fy < 0 ? 'neg' : ''}">${cr(r.net_sales_fy)}</span>` },
      { label: 'Open actions', cls: 'r', render: (r) => html`${num(r.opp_open)}<div class="small ${r.opp_overdue ? 'neg' : 'muted'}">${num(r.opp_overdue)} overdue · ${num(r.opp_untouched)} untouched</div>` },
      { label: 'Converted 30d', cls: 'r', render: (r) => html`${num(r.converted_30d)}<div class="small muted">${num(r.converted_by_rm_30d)} closed by RM</div>` },
      { label: 'Interactions 30d', cls: 'r', render: (r) => html`${num(r.activities_30d)}<div class="small muted">${num(r.meetings_30d)} meetings · last ${ago(r.last_activity)}</div>` },
      { label: `Met this quarter`, render: (r) => html`${progress(r.q_coverage)}<div class="small muted">${r.q_met}/${r.q_clients} clients</div>` },
      { label: 'Discipline', cls: 'r', render: (r) => html`<strong class="${r.discipline < 40 ? 'neg' : r.discipline >= 70 ? 'pos' : ''}">${r.discipline}</strong>` },
    ], lb.rows, { empty: 'No RMs set up yet.' })}</div>
    <div class="grid g2">
      <div class="panel flush"><h2>Largest clients</h2>${table([
        { label: 'Client', render: (c) => html`<a href="#/investors/${c.id}">${c.name}</a>` },
        { label: 'AUM', cls: 'r', render: (c) => cr(c.total_aum) }, { label: 'Share', cls: 'r', render: (c) => `${c.pct}%` },
      ], conc.topClients.slice(0, 10))}</div>
      <div class="panel flush"><h2>Largest families</h2>${table([
        { label: 'Family', render: (h) => html`<a href="#/households/${h.id}">${h.name}</a>` },
        { label: 'Members', cls: 'r', render: (h) => num(h.members) }, { label: 'AUM', cls: 'r', render: (h) => cr(h.aum) },
      ], conc.topHouseholds.slice(0, 10))}</div>
    </div>`);
}
