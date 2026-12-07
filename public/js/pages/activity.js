import { get } from '../api.js';
import { session } from '../state.js';
import { html, mount, on } from '../ui/dom.js';
import { dateTime, num, label, roleName } from '../ui/format.js';
import { table, select } from '../ui/components.js';

export const KIND_LABEL = { interaction: 'Client interactions', review: 'Quarterly reviews', ticket: 'Service desk', conversion: 'Actions converted',
  lead: 'Leads closed', import: 'NJ imports', contest: 'Contests' };
const KIND_BADGE = { interaction: '', review: 'gold', ticket: 'warn', conversion: 'ok', lead: 'ok', import: '', contest: 'gold' };

export const feedRow = (r) => html`<span class="b ${KIND_BADGE[r.kind] || ''}">${label(r.kind)}</span>
  ${r.link ? html`<a href="${r.link}">${r.title}</a>` : r.title}${r.subject_name ? html`<div class="small muted">${r.subject_name}</div>` : ''}`;

export async function render(el) {
  const f = { days: 7 };
  const people = session.directory.filter((u) => u.role !== 'admin');
  const draw = async () => {
    const d = await get('/api/head/feed', f);
    mount(el, html`<div class="head"><div><p class="lede">Every client interaction, quarterly review, service-request update, conversion, lead, NJ import and contest — with who did it.</p></div></div>
      <div class="filters">
        <div class="seg">${[[1, 'Today'], [7, '7 days'], [30, '30 days'], [90, '90 days']].map(([v, t]) => html`<button data-days="${v}" class="${f.days === v ? 'on' : ''}">${t}</button>`)}</div>
        ${select('kind', Object.entries(KIND_LABEL), f.kind, { blank: 'Everything' })}
        ${select('userId', people.map((u) => [u.id, `${u.full_name} · ${roleName(u.role)}`]), f.userId, { blank: 'Everyone' })}
      </div>
      <div class="stat-row" style="margin-bottom:14px">${Object.entries(KIND_LABEL).map(([k, t]) => html`<div class="stat"><div class="v">${num(d.counts[k] || 0)}</div><div class="l">${t}</div></div>`)}</div>
      <div class="panel flush"><h2>${num(d.rows.length)} events</h2>${table([
        { label: 'When', render: (r) => html`<span class="small">${dateTime(r.at)}</span>` },
        { label: 'Who', render: (r) => html`${r.actor || 'Sangam'}${r.actor_role ? html`<div class="small muted">${roleName(r.actor_role)}</div>` : ''}` },
        { label: 'What happened', render: feedRow },
      ], d.rows, { empty: 'Nothing matches these filters.' })}</div>`);
  };
  on(el, 'click', '[data-days]', (e, b) => { f.days = Number(b.dataset.days); draw(); });
  on(el, 'change', 'select', (e, s) => { f[s.name] = s.value || undefined; draw(); });
  await draw();
}
