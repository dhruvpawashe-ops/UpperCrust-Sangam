import { get, patch } from '../api.js';
import { isManager } from '../state.js';
import { html, mount, on } from '../ui/dom.js';
import { dueIn, date } from '../ui/format.js';
import { table, priBadge, statusBadge, toast } from '../ui/components.js';
import { addTask } from '../ui/actions.js';

export async function render(el) {
  const f = { view: 'mine', status: 'open' };
  const draw = async () => {
    const rows = await get('/api/tasks', f);
    const views = [['mine', 'Assigned to me'], ['delegated', 'Assigned by me'], ...(isManager() ? [['all', 'Team']] : [])];
    mount(el, html`<div class="head"><div><h1>Tasks</h1><p class="lede">Overdue tasks are escalated to your manager after 48 hours.</p></div>
      <div class="actions"><button class="btn primary" data-act="new">New task</button></div></div>
      <div class="filters">
        <div class="seg">${views.map(([v, t]) => html`<button data-view="${v}" class="${f.view === v ? 'on' : ''}">${t}</button>`)}</div>
        <div class="seg">${[['open', 'Open'], ['closed', 'Done']].map(([v, t]) => html`<button data-st="${v}" class="${f.status === v ? 'on' : ''}">${t}</button>`)}</div>
      </div>
      <div class="panel flush">${table([
        { label: 'Task', render: (t) => html`<strong>${t.title}</strong>${t.description ? html`<div class="small muted">${t.description}</div>` : ''}
          ${t.escalated_at ? html`<span class="b bad">Escalated</span>` : ''}` },
        { label: 'For', render: (t) => (t.investor_id ? html`<a href="#/investors/${t.investor_id}">${t.investor}</a>` : t.lead || '') },
        { label: 'Owner', render: (t) => html`${t.assignee}<div class="small muted">from ${t.created_by_name || 'Sangam'}</div>` },
        { label: 'Priority', render: (t) => priBadge(t.priority) },
        { label: 'Due', render: (t) => { if (f.status === 'closed') return date(t.completed_at); const d = dueIn(t.due_at); return html`<span class="${d.cls}">${d.text}</span>`; } },
        { label: '', render: (t) => (f.status === 'open' ? html`<button class="btn sm" data-done="${t.id}">Mark done</button>` : statusBadge(t.status)) },
      ], rows, { empty: f.status === 'open' ? 'No open tasks.' : 'Nothing completed yet.' })}</div>`);
  };
  on(el, 'click', '[data-view]', (e, b) => { f.view = b.dataset.view; draw(); });
  on(el, 'click', '[data-st]', (e, b) => { f.status = b.dataset.st; draw(); });
  on(el, 'click', '[data-act="new"]', async () => { if (await addTask()) draw(); });
  on(el, 'click', '[data-done]', async (e, b) => { await patch(`/api/tasks/${b.dataset.done}`, { status: 'done' }); toast('Task done'); draw(); });
  await draw();
}
