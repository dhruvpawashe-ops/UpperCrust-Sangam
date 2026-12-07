import { get } from '../api.js';
import { html, mount } from '../ui/dom.js';
import { num, label, roleName } from '../ui/format.js';
import { table } from '../ui/components.js';

export async function render(el) {
  const o = await get('/api/analytics/ops');
  const st = Object.fromEntries(o.byStatus.map((s) => [s.status, s.n]));
  const active = ['open', 'in_progress', 'pending_client', 'pending_amc'].reduce((s, k) => s + (st[k] || 0), 0);
  mount(el, html`<div class="head"><div><h1>Operations</h1><p class="lede">How fast client requests are handled, and who is carrying the load.</p></div></div>
    <section class="book">
      <div><div class="v">${o.sla.compliance === null ? '—' : `${o.sla.compliance}%`}</div><div class="l">Resolved within SLA (30 days)</div><div class="d muted">${num(o.sla.resolved)} resolved</div></div>
      <div><div class="v">${num(active)}</div><div class="l">Active requests</div><div class="d muted">${num(st.pending_client || 0)} waiting on clients</div></div>
      <div><div class="v">${o.sla.avg_first_response_h ?? '—'} h</div><div class="l">Average first response</div></div>
      <div><div class="v">${o.sla.avg_resolution_h ?? '—'} h</div><div class="l">Average resolution</div><div class="d muted">${num(o.sla.reopens || 0)} reopened</div></div>
    </section>
    <div class="grid g2">
      <div class="panel flush"><h2>Load by person</h2>${table([
        { label: 'Person', render: (u) => html`<strong>${u.full_name}</strong><div class="small muted">${roleName(u.role)}</div>` },
        { label: 'Active', cls: 'r', render: (u) => num(u.active) },
        { label: 'Overdue', cls: 'r', render: (u) => html`<span class="${u.overdue ? 'neg' : ''}">${num(u.overdue)}</span>` },
        { label: 'Resolved 30d', cls: 'r', render: (u) => num(u.resolved_30d) },
        { label: 'Breached 30d', cls: 'r', render: (u) => html`<span class="${u.breached_30d ? 'neg' : ''}">${num(u.breached_30d)}</span>` },
      ], o.load, { empty: 'No operations staff yet.' })}</div>
      <div class="panel flush"><h2>Requests by type (90 days)</h2>${table([
        { label: 'Type', key: 'name' }, { label: 'Total', cls: 'r', render: (c) => num(c.n) },
        { label: 'Active', cls: 'r', render: (c) => num(c.active) },
        { label: 'Avg hours', cls: 'r', render: (c) => c.avg_hours ?? '—' },
      ], o.byCategory, { empty: 'No requests yet.' })}</div>
      <div class="panel flush"><h2>Age of active requests</h2>${table([
        { label: 'Age', key: 'bucket' }, { label: 'Requests', cls: 'r', render: (a) => num(a.n) },
      ], o.aging, { empty: 'Nothing active.' })}</div>
    </div>`);
}
