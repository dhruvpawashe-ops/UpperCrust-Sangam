import { get } from '../api.js';
import { go } from '../app.js';
import { isOps, session, can } from '../state.js';
import { html, mount, on } from '../ui/dom.js';
import { dueIn, date } from '../ui/format.js';
import { table, statusBadge, priBadge, select } from '../ui/components.js';
import { raiseTicket } from '../ui/actions.js';

export async function render(el) {
  const cats = await get('/api/tickets/categories');
  const f = { view: 'active', ...(isOps() && session.user.role === 'ops_executive' ? { mine: 1 } : {}) };
  const draw = async () => {
    const rows = await get('/api/tickets', f);
    const breached = rows.filter((t) => t.sla_breached && !['resolved', 'closed', 'cancelled'].includes(t.status)).length;
    mount(el, html`<div class="head"><div><h1>Service desk</h1>
      <p class="lede">Every client request goes here — never on WhatsApp. Each request has an owner in operations and a deadline.</p></div>
      <div class="actions">${can('tickets.raise') ? html`<button class="btn primary" data-act="new">Raise request</button>` : ''}</div></div>
      <div class="filters">
        <div class="seg">${[['active', 'Active'], ['closed', 'Done'], ['all', 'All']].map(([v, t]) => html`<button data-view="${v}" class="${f.view === v ? 'on' : ''}">${t}</button>`)}</div>
        <form class="filters" data-filters style="margin:0">
          <input type="search" name="q" placeholder="SR number, subject or investor" value="${f.q || ''}">
          ${select('categoryId', cats.map((c) => [c.id, c.name]), f.categoryId, { blank: 'All request types' })}
          ${isOps() ? html`<label style="display:flex;gap:6px;align-items:center;margin:0"><input type="checkbox" name="mine" ${f.mine ? 'checked' : ''} style="width:auto"> Assigned to me</label>` : ''}
          <label style="display:flex;gap:6px;align-items:center;margin:0"><input type="checkbox" name="breached" ${f.breached ? 'checked' : ''} style="width:auto"> SLA breached</label>
          <button class="btn">Apply</button></form></div>
      ${breached ? html`<div class="notice bad">${breached} active request(s) are past their SLA.</div>` : ''}
      <div class="panel flush">${table([
        { label: 'Request', render: (t) => html`<strong>${t.number}</strong><div class="small muted">${date(t.created_at)}</div>` },
        { label: 'Type', render: (t) => html`${t.category}<div class="small muted">${t.subject}</div>` },
        { label: 'Investor', render: (t) => t.investor || '—' },
        { label: 'Priority', render: (t) => priBadge(t.priority) },
        { label: 'Status', render: (t) => html`${statusBadge(t.status)} ${t.sla_breached ? html`<span class="b bad">SLA</span>` : ''}` },
        { label: 'Owner', render: (t) => html`${t.assignee || html`<span class="b warn">Unassigned</span>`}<div class="small muted">RM ${t.rm_name || t.raised_by_name}</div>` },
        { label: 'Due', render: (t) => {
          if (!['open', 'in_progress', 'pending_amc', 'pending_client'].includes(t.status)) return date(t.resolved_at);
          if (t.status === 'pending_client') return html`<span class="muted">Paused</span>`;
          const d = dueIn(t.due_at); return html`<span class="${d.cls}">${d.text}</span>`;
        } },
      ], rows, { rowAttr: (t) => `class="click" data-id="${t.id}"`, empty: 'No requests here.' })}</div>`);
  };
  on(el, 'click', '[data-view]', (e, b) => { f.view = b.dataset.view; draw(); });
  on(el, 'submit', '[data-filters]', (e, form) => {
    e.preventDefault();
    f.q = form.elements.q.value.trim() || undefined; f.categoryId = form.elements.categoryId.value || undefined;
    f.mine = form.elements.mine?.checked ? 1 : undefined; f.breached = form.elements.breached.checked ? 1 : undefined;
    draw();
  });
  on(el, 'click', 'tr[data-id]', (e, tr) => go(`tickets/${tr.dataset.id}`));
  on(el, 'click', '[data-act="new"]', async () => { const t = await raiseTicket(); if (t) go(`tickets/${t.id}`); });
  await draw();
}
