import { get } from '../api.js';
import { session, can, isOps } from '../state.js';
import { html, mount } from '../ui/dom.js';
import { cr, num, date, label, signed, dueIn } from '../ui/format.js';
import { priDot, tierBadge, table, empty, progress } from '../ui/components.js';
import { chart, PALETTE } from '../ui/chart.js';

const EVENT_TEXT = {
  sip_stopped: 'SIP stopped', sip_reduced: 'SIP reduced', sip_started: 'SIP started', sip_increased: 'SIP increased',
  redemption: 'Redemption', fresh_investment: 'Fresh money in', aum_zero: 'Fully exited', reactivated: 'Came back',
  new_investor: 'New investor', rm_changed: 'RM changed', dropped_from_feed: 'Dropped from NJ report', returned_to_feed: 'Back in NJ report',
};
const GOOD = new Set(['sip_started', 'sip_increased', 'fresh_investment', 'reactivated', 'new_investor']);

export async function render(el) {
  const sales = can('sales.work');
  const [ov, opps, tasks, changes, tickets, cov] = await Promise.all([
    get('/api/analytics/overview'),
    sales ? get('/api/opportunities', { pageSize: 8 }) : null,
    get('/api/tasks', { view: 'mine' }),
    can('investors.read') ? get('/api/analytics/changes') : null,
    isOps() ? get('/api/tickets', { mine: 1 }) : null,
    sales ? get('/api/reviews/coverage') : null,
  ]);
  const qTot = cov ? cov.byRm.reduce((a, r) => ({ c: a.c + r.clients, m: a.m + r.met }), { c: 0, m: 0 }) : null;
  const b = ov.book;
  const trend = ov.trend;
  const prev = trend.length > 1 ? trend[trend.length - 2] : null;
  const delta = (k) => (prev ? b[k] - prev[k] : null);
  const firstName = session.user.fullName.split(' ')[0];
  const sipPenetration = b.investors ? Math.round((100 * b.sip_investors) / (b.investors - b.dormant || 1)) : 0;

  mount(el, html`
    <div class="head"><div><h1>Good ${greeting()}, ${firstName}</h1>
      <p class="lede">${ov.asOn ? html`Book as per NJ report of ${date(ov.asOn)}.` : 'No NJ report loaded yet. Ask your admin to import the Business Insight Report.'}</p></div></div>

    ${ov.asOn ? html`<section class="book" aria-label="Book of business">
      <div><div class="v">${cr(b.total_aum)}</div><div class="l">Total AUM (MF + PMS)</div>
        ${delta('total_aum') !== null ? html`<div class="d ${delta('total_aum') >= 0 ? 'pos' : 'neg'}">${signed(delta('total_aum'))} since last report</div>` : ''}</div>
      <div><div class="v">${cr(b.live_sip)}</div><div class="l">Live SIP per month</div>
        ${delta('live_sip') !== null ? html`<div class="d ${delta('live_sip') >= 0 ? 'pos' : 'neg'}">${signed(delta('live_sip'))}</div>` : html`<div class="d muted">${num(b.sip_investors)} investors · ${sipPenetration}% of active</div>`}</div>
      <div><div class="v">${cr(b.net_sales_fy)}</div><div class="l">Net sales this FY</div><div class="d muted">SIP net ${cr(b.net_sip_sales_fy)}</div></div>
      <div><div class="v">${num(b.investors)}</div><div class="l">Investors</div><div class="d muted">${num(b.households)} families · ${num(b.dormant)} at zero AUM</div></div>
    </section>` : ''}

    <div class="grid g21">
      <div class="grid">
        ${sales ? html`<div class="panel">
          <div class="panel-head"><h2>Do these first</h2><a class="right" href="#/opportunities">All ${num(opps.total)} actions</a></div>
          ${opps.rows.length ? html`<ul class="items">${opps.rows.map((o) => html`<li>${priDot(o.priority)}
            <div class="grow"><div class="t"><a href="#/investors/${o.investor_id}">${o.investor}</a> — ${o.title}</div>
            <div class="s">${o.detail}</div></div>
            <div class="small ${o.due_date < today() ? 'neg' : 'muted'}">${o.due_date < today() ? 'Overdue' : `By ${date(o.due_date)}`}</div></li>`)}</ul>`
          : empty('No open actions. Nice.')}
        </div>` : ''}
        ${tickets ? html`<div class="panel"><div class="panel-head"><h2>My service queue</h2><a class="right" href="#/tickets">Open desk</a></div>
          ${table([
            { label: 'Ticket', render: (t) => html`<a href="#/tickets/${t.id}">${t.number}</a>` },
            { label: 'Request', render: (t) => html`${t.category}<div class="small muted">${t.investor || ''}</div>` },
            { label: 'Due', render: (t) => { const d = dueIn(t.due_at); return html`<span class="${d.cls}">${d.text}</span>`; } },
          ], tickets.slice(0, 8), { empty: 'Queue is clear.' })}</div>` : ''}
        ${trend.length ? html`<div class="panel"><div class="panel-head"><h2>AUM and SIP by report</h2></div>
          <div class="chart-box"><canvas id="trend"></canvas></div>
          ${trend.length < 2 ? html`<p class="small muted">Import the NJ report every week to build this trend.</p>` : ''}</div>` : ''}
        ${changes && changes.rows.length ? html`<div class="panel flush"><h2>What changed in the latest report</h2>
          ${table([
            { label: 'Investor', render: (r) => html`<a href="#/investors/${r.investor_id}">${r.investor}</a>` },
            { label: 'Change', render: (r) => html`<span class="b ${GOOD.has(r.event_type) ? 'ok' : 'bad'}">${EVENT_TEXT[r.event_type] || label(r.event_type)}</span>` },
            { label: 'Amount', cls: 'r', render: (r) => (r.amount ? cr(r.amount) : '') },
            { label: 'RM', render: (r) => r.rm_name || 'Unassigned' },
          ], changes.rows.slice(0, 15))}</div>` : ''}
      </div>
      <div class="grid" style="align-content:start">
        ${qTot ? html`<div class="panel"><div class="panel-head"><h2>Quarterly reviews</h2><a class="right" href="#/reviews">Open</a></div>
          <div class="stat-row" style="margin-bottom:10px">
            <div class="stat"><div class="v">${qTot.c ? Math.round((100 * qTot.m) / qTot.c) : 0}%</div><div class="l">Clients met this quarter</div></div>
            <div class="stat"><div class="v">${num(qTot.c - qTot.m)}</div><div class="l">Still to meet</div></div>
            <div class="stat"><div class="v">${num(cov.daysLeft)}</div><div class="l">Days left</div></div></div>
          ${progress(qTot.c ? Math.round((100 * qTot.m) / qTot.c) : 0)}</div>` : ''}
        <div class="panel"><div class="panel-head"><h2>My tasks</h2><a class="right" href="#/tasks">All</a></div>
          <div class="stat-row" style="margin-bottom:10px">
            <div class="stat"><div class="v ${ov.mine.tasks_overdue ? 'neg' : ''}">${ov.mine.tasks_overdue}</div><div class="l">Overdue</div></div>
            <div class="stat"><div class="v">${ov.mine.tasks_today}</div><div class="l">Due today</div></div>
            <div class="stat"><div class="v">${ov.mine.tickets_open}</div><div class="l">Open tickets</div></div>
          </div>
          ${tasks.length ? html`<ul class="items">${tasks.slice(0, 6).map((t) => html`<li><div class="grow"><div class="t">${t.title}</div>
            <div class="s">${t.investor || t.lead || ''}</div></div><div class="small ${t.overdue ? 'neg' : 'muted'}">${date(t.due_at)}</div></li>`)}</ul>`
          : html`<p class="muted small">No open tasks.</p>`}
        </div>
        ${ov.pipeline.length ? html`<div class="panel"><h2>Open pipeline</h2>
          ${table([
            { label: 'Type', render: (p) => label(p.kind) },
            { label: 'Items', cls: 'r', render: (p) => num(p.n) },
            { label: 'Value', cls: 'r', render: (p) => (p.value ? cr(p.value) : '—') },
            { label: 'Overdue', cls: 'r', render: (p) => html`<span class="${p.overdue ? 'neg' : ''}">${num(p.overdue)}</span>` },
          ], ov.pipeline)}</div>` : ''}
        ${ov.tiers.length ? html`<div class="panel"><h2>Clients by tier</h2>
          ${table([
            { label: 'Tier', render: (t) => tierBadge(t.tier) },
            { label: 'Clients', cls: 'r', render: (t) => num(t.n) },
            { label: 'AUM', cls: 'r', render: (t) => cr(t.aum) },
          ], ov.tiers)}
          <p class="small muted">Platinum ≥ ₹1 Cr · Gold ≥ ₹50 L · Silver ≥ ₹10 L</p></div>` : ''}
        ${ov.asOn ? html`<div class="panel"><h2>Untapped</h2><ul class="items">
          <li><div class="grow"><a href="#/investors?segment=gap">Goal gaps (lumpsum)</a></div><strong>${cr(b.lumpsum_gap)}</strong></li>
          <li><div class="grow"><a href="#/investors?segment=no_sip">Invested, no SIP</a></div><strong>${num(b.no_sip)}</strong></li>
          <li><div class="grow"><a href="#/investors?segment=not_contacted_90">Not contacted in 90 days</a></div><strong>${num(b.not_contacted_90)}</strong></li>
          <li><div class="grow">No E-Wealth account</div><strong>${num(b.no_ewa)}</strong></li></ul></div>` : ''}
      </div>
    </div>`);

  if (trend.length) {
    chart(el.querySelector('#trend'), {
      type: 'line',
      data: { labels: trend.map((t) => date(t.as_on_date)), datasets: [
        { label: 'Total AUM (₹ Cr)', data: trend.map((t) => t.total_aum / 1e7), borderColor: PALETTE.gold, backgroundColor: PALETTE.gold, yAxisID: 'y', tension: 0.25 },
        { label: 'Live SIP (₹ L/month)', data: trend.map((t) => t.live_sip / 1e5), borderColor: PALETTE.ink, backgroundColor: PALETTE.ink, yAxisID: 'y1', tension: 0.25 },
      ] },
      options: { scales: { x: { grid: { display: false } }, y: { position: 'left', grid: { color: PALETTE.line } }, y1: { position: 'right', grid: { display: false } } } },
    });
  }
}

const today = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
function greeting() {
  const h = new Date(Date.now() + 5.5 * 3600e3).getUTCHours();
  return h < 12 ? 'morning' : h < 17 ? 'afternoon' : 'evening';
}
