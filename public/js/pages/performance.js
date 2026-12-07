import { get } from '../api.js';
import { query } from '../app.js';
import { isManager, session } from '../state.js';
import { html, mount, on } from '../ui/dom.js';
import { cr, num, date, signed } from '../ui/format.js';
import { table, select } from '../ui/components.js';
import { chart, PALETTE } from '../ui/chart.js';

const HORIZONS = [['this_month', 'This month'], ['last_month', 'Last month'], ['this_quarter', 'This quarter'], ['last_quarter', 'Last quarter'],
  ['fy_to_date', 'FY to date'], ['last_30', 'Last 30 days'], ['last_90', 'Last 90 days'], ['custom', 'Custom']];
const HEADLINE = ['sip_gross', 'lumpsum', 'net_sales', 'new_accounts', 'reviews', 'interactions'];
const fmt = (m, v) => (v === null || v === undefined ? '—' : m.money ? cr(v) : num(Math.round(v * 10) / 10));

export async function render(el) {
  const f = { horizon: 'this_month', ...query() };
  const draw = async () => {
    const d = await get('/api/performance', f);
    const by = Object.fromEntries(d.metrics.map((m) => [m.metric, m]));
    const mine = d.user.id === session.user.id;
    const people = session.directory.filter((u) => ['rm', 'branch_manager'].includes(u.role));
    mount(el, html`<div class="head"><div><h1>${mine ? 'My performance' : `Performance · ${d.user.full_name}`}</h1>
      <p class="lede">${d.period.label} (${date(d.period.from)} – ${date(d.period.to)}), compared with the ${d.period.days} days before and with the team average.
        ${d.basis ? html` Money figures: NJ reports of ${date(d.basis.startDate)} → ${date(d.basis.endDate)}.` : ' Money figures need two NJ reports in this period.'}</p></div>
      <div class="actions">${isManager() ? select('userId', people.map((u) => [u.id, u.full_name]), d.user.id) : ''}</div></div>
      <div class="filters"><div class="seg">${HORIZONS.map(([v, t]) => html`<button data-h="${v}" class="${f.horizon === v ? 'on' : ''}">${t}</button>`)}</div>
        ${f.horizon === 'custom' ? html`<form data-custom class="filters" style="margin:0"><input type="date" name="from" value="${f.from || ''}" required>
          <input type="date" name="to" value="${f.to || ''}" required><button class="btn sm">Apply</button></form>` : ''}</div>
      <section class="book six">${HEADLINE.map((k) => {
        const m = by[k]; const ch = m.value !== null && m.previous !== null ? m.value - m.previous : null;
        return html`<div class="${ch === null ? '' : ch > 0 ? 'grn' : ch < 0 ? 'red' : ''}"><div class="v">${fmt(m, m.value)}</div><div class="l">${m.label}</div>
          <div class="d">${ch === null ? 'no comparison' : html`<span class="${ch >= 0 ? 'pos' : 'neg'}">${m.money ? signed(ch) : (ch > 0 ? '+' : '') + num(ch)}</span> vs previous`}${m.rank ? ` · #${m.rank} of ${m.of}` : ''}</div></div>`;
      })}</section>
      <div class="grid g21">
        <div class="panel flush"><h2>All measures</h2>${table([
          { label: 'Measure', render: (m) => html`${m.label}<div class="small muted">${m.source === 'nj' ? 'from NJ reports' : 'from Sangam'}</div>` },
          { label: 'This period', cls: 'r', render: (m) => html`<strong>${fmt(m, m.value)}</strong>` },
          { label: 'Previous', cls: 'r', render: (m) => fmt(m, m.previous) },
          { label: 'Change', cls: 'r', render: (m) => { if (m.value === null || m.previous === null) return '—'; const c = m.value - m.previous; return html`<span class="${c > 0 ? 'pos' : c < 0 ? 'neg' : ''}">${m.money ? signed(c) : (c > 0 ? '+' : '') + num(c)}</span>`; } },
          { label: 'Team average', cls: 'r', render: (m) => fmt(m, m.teamAvg) },
          { label: 'Rank', cls: 'r', render: (m) => (m.rank ? `#${m.rank} of ${m.of}` : '—') },
        ], d.metrics)}</div>
        <div class="panel"><h2>Book across NJ reports</h2>${d.trend.length > 1 ? html`<div class="chart-box"><canvas id="pf"></canvas></div>`
          : html`<p class="small muted">The trend appears after two or more weekly NJ reports.</p>`}
          ${d.trend.length ? html`<dl class="kv" style="margin-top:10px"><dt>Clients</dt><dd>${num(d.trend[d.trend.length - 1].clients)}</dd>
            <dt>AUM</dt><dd>${cr(d.trend[d.trend.length - 1].aum)}</dd><dt>Live SIP</dt><dd>${cr(d.trend[d.trend.length - 1].sip)} / month</dd></dl>` : ''}</div>
      </div>`);
    if (d.trend.length > 1) {
      chart(el.querySelector('#pf'), { type: 'line', data: { labels: d.trend.map((t) => date(t.as_on_date)), datasets: [
        { label: 'AUM (₹ Cr)', data: d.trend.map((t) => t.aum / 1e7), borderColor: PALETTE.gold, backgroundColor: PALETTE.gold, yAxisID: 'y', tension: 0.25 },
        { label: 'SIP (₹ L/mo)', data: d.trend.map((t) => t.sip / 1e5), borderColor: PALETTE.ink, backgroundColor: PALETTE.ink, yAxisID: 'y1', tension: 0.25 }] },
        options: { scales: { x: { grid: { display: false } }, y: { position: 'left', grid: { color: PALETTE.line } }, y1: { position: 'right', grid: { display: false } } } } });
    }
  };
  on(el, 'click', '[data-h]', (e, b) => {
    f.horizon = b.dataset.h;
    if (f.horizon === 'custom') {
      const t = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
      f.from ||= `${t.slice(0, 8)}01`; f.to ||= t;
    } else { delete f.from; delete f.to; }
    draw();
  });
  on(el, 'submit', '[data-custom]', (e, form) => { e.preventDefault(); f.from = form.from.value; f.to = form.to.value; draw(); });
  on(el, 'change', 'select[name="userId"]', (e, s) => { f.userId = s.value; draw(); });
  await draw();
}
