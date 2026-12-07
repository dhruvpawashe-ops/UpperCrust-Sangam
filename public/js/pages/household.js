import { get } from '../api.js';
import { go } from '../app.js';
import { html, mount, on } from '../ui/dom.js';
import { cr, pct } from '../ui/format.js';
import { table, tierBadge } from '../ui/components.js';

export async function render(el, { id }) {
  const r = await get(`/api/investors/households/${id}`);
  const sum = (k) => r.members.reduce((s, m) => s + (m[k] || 0), 0);
  mount(el, html`<div class="head"><div><div class="small muted"><a href="#/investors">Investors</a> / Family</div>
    <h1>${r.household.name} family</h1><p class="lede">${r.members.length} members</p></div></div>
    <section class="book"><div><div class="v">${cr(sum('total_aum'))}</div><div class="l">Family AUM</div></div>
      <div><div class="v">${cr(sum('live_sip'))}</div><div class="l">Family SIP / month</div></div>
      <div><div class="v">${cr(sum('lumpsum_gap'))}</div><div class="l">Goal gap</div></div>
      <div><div class="v">${r.members.length}</div><div class="l">Members</div></div></section>
    <div class="panel flush">${table([
      { label: 'Member', render: (m) => html`<strong>${m.name}</strong>` }, { label: 'Tier', render: (m) => tierBadge(m.tier) },
      { label: 'RM', key: 'rm_name' }, { label: 'AUM', cls: 'r', render: (m) => cr(m.total_aum) },
      { label: 'SIP', cls: 'r', render: (m) => cr(m.live_sip) }, { label: 'XIRR', cls: 'r', render: (m) => pct(m.xirr) },
      { label: 'Goal gap', cls: 'r', render: (m) => cr(m.lumpsum_gap) },
    ], r.members, { rowAttr: (m) => `class="click" data-id="${m.id}"` })}</div>`);
  on(el, 'click', 'tr[data-id]', (e, tr) => go(`investors/${tr.dataset.id}`));
}
