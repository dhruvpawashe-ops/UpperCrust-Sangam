import { get } from '../api.js';
import { html, mount, on } from '../ui/dom.js';
import { dateTime, label } from '../ui/format.js';
import { table, select } from '../ui/components.js';

const ENTITIES = ['user', 'import_batch', 'investor', 'ticket', 'opportunity', 'task', 'lead', 'target', 'rm_code', 'ticket_category', 'activity'];

export async function render(el) {
  const f = {};
  const draw = async () => {
    const rows = await get('/api/audit', f);
    mount(el, html`<div class="head"><div><h1>Audit trail</h1><p class="lede">Every change, sign-in and PAN reveal, with who did it and when. Entries cannot be edited.</p></div></div>
      <form class="filters" data-f>${select('entity', ENTITIES, f.entity, { blank: 'Everything' })}<button class="btn">Filter</button></form>
      <div class="panel flush">${table([
        { label: 'When', render: (a) => dateTime(a.at) }, { label: 'Who', render: (a) => a.actor || 'System' },
        { label: 'Action', render: (a) => html`${label(a.action)} <span class="muted">${label(a.entity)}</span>` },
        { label: 'Details', render: (a) => html`<code class="small">${JSON.stringify(a.after || a.before || {}).slice(0, 160)}</code>` },
        { label: 'IP', render: (a) => html`<span class="small muted">${a.ip || ''}</span>` },
      ], rows)}</div>`);
  };
  on(el, 'submit', '[data-f]', (e, form) => { e.preventDefault(); f.entity = form.entity.value || undefined; draw(); });
  await draw();
}
