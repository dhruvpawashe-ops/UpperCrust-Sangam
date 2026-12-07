import { get, put } from '../api.js';
import { can } from '../state.js';
import { html, mount, on } from '../ui/dom.js';
import { cr, num, date } from '../ui/format.js';
import { progress, modal, field, select, toast } from '../ui/components.js';

const MONEY = new Set(['net_sales', 'sip_added', 'aum_growth']);
const fmt = (m, v) => (v === null || v === undefined ? '—' : MONEY.has(m) ? cr(v) : num(v));

export async function render(el) {
  let month = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 7);
  let data;
  const draw = async () => {
    data = await get('/api/targets', { month });
    const metrics = Object.entries(data.metrics);
    mount(el, html`<div class="head"><div><h1>Targets</h1>
      <p class="lede">Sales numbers come from the NJ reports (first vs latest report of the month), so they can't be typed in.
      ${data.basis ? html`This month compares ${date(data.basis.startDate)} with ${date(data.basis.endDate)}.` : 'At least two reports are needed this month for sales actuals.'}</p></div>
      <div class="actions"><input type="month" value="${month}" data-month style="width:auto">
        ${can('targets.manage') ? html`<button class="btn primary" data-act="set">Set a target</button>` : ''}</div></div>
      <div class="panel flush"><div class="table-wrap"><table><thead><tr><th>Person</th>${metrics.map(([, l]) => html`<th>${l}</th>`)}</tr></thead>
        <tbody>${data.rows.map((r) => html`<tr><td><strong>${r.name}</strong></td>${r.metrics.map((m) => html`<td>
          <div class="num">${fmt(m.metric, m.actual)}${m.target !== null ? html` <span class="muted">/ ${fmt(m.metric, m.target)}</span>` : ''}</div>
          ${m.target !== null ? progress(m.pct) : ''}</td>`)}</tr>`)}</tbody></table></div></div>`);
  };
  on(el, 'change', '[data-month]', (e, i) => { month = i.value; draw(); });
  on(el, 'click', '[data-act="set"]', async () => {
    const ok = await modal({ title: `Set target for ${month}`, submitLabel: 'Save target',
      body: html`${field('Person', select('userId', data.rows.map((r) => [r.userId, r.name]), ''))}
        ${field('Measure', select('metric', Object.entries(data.metrics), 'net_sales'))}
        ${field('Target', html`<input name="targetValue" data-type="number" required inputmode="numeric">`)}`,
      onSubmit: (d) => put('/api/targets', { ...d, month }) });
    if (ok) { toast('Target saved'); draw(); }
  });
  await draw();
}
