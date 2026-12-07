import { get } from '../api.js';
import { query, go } from '../app.js';
import { isManager, session } from '../state.js';
import { html, mount, on } from '../ui/dom.js';
import { cr, num, pct, ago } from '../ui/format.js';
import { table, pager, tierBadge, select } from '../ui/components.js';

const SEGMENTS = [['', 'All investors'], ['gap', 'Has goal gap'], ['no_sip', 'Invested, no SIP'], ['sip', 'Running SIP'],
  ['not_contacted_90', 'Not contacted in 90 days'], ['dormant', 'Zero AUM']];

export async function render(el) {
  const f = { page: 1, pageSize: 50, sort: 'aum', ...query() };
  const draw = async () => {
    const r = await get('/api/investors', f);
    mount(el, html`
      <div class="head"><div><h1>Investors</h1><p class="lede">${num(r.total)} investors · ${cr(r.aum)} AUM · ${cr(r.sip)} SIP/month · ${cr(r.gap)} goal gap</p></div></div>
      <form class="filters" data-filters>
        <input type="search" name="q" placeholder="Name or family" value="${f.q || ''}">
        ${select('segment', SEGMENTS, f.segment)}
        ${select('tier', ['platinum', 'gold', 'silver', 'bronze', 'dormant'], f.tier, { blank: 'Any tier' })}
        ${isManager() ? select('ownerId', session.directory.filter((u) => ['rm', 'branch_manager'].includes(u.role)).map((u) => [u.id, u.full_name]), f.ownerId, { blank: 'Any RM' }) : ''}
        <button class="btn">Apply</button>
      </form>
      <div class="panel flush">
        ${table([
          { label: 'Investor', render: (i) => html`<strong>${i.name}</strong><div class="small muted">${i.household !== i.name ? i.household : ''}</div>` },
          { label: 'Tier', render: (i) => tierBadge(i.tier) },
          { label: 'RM', render: (i) => i.rm_name || html`<span class="b warn">Unassigned</span>` },
          { label: 'Total AUM', cls: 'r', sort: 'aum', render: (i) => cr(i.total_aum) },
          { label: 'Live SIP', cls: 'r', sort: 'sip', render: (i) => cr(i.live_sip) },
          { label: 'Net sales FY', cls: 'r', sort: 'net_sales', render: (i) => html`<span class="${i.net_sales_fy < 0 ? 'neg' : ''}">${cr(i.net_sales_fy)}</span>` },
          { label: 'XIRR', cls: 'r', sort: 'xirr', render: (i) => pct(i.xirr) },
          { label: 'Goal gap', cls: 'r', sort: 'gap', render: (i) => (i.lumpsum_gap ? cr(i.lumpsum_gap) : '') },
          { label: 'Last contact', sort: 'contacted', render: (i) => html`<span class="small muted">${ago(i.last_contacted_at)}</span>` },
        ], r.rows, { sort: f.sort, rowAttr: (i) => `class="click" data-id="${i.id}"`, empty: 'No investors match these filters.' })}
        ${pager(r)}
      </div>`);
  };
  on(el, 'submit', '[data-filters]', (e, form) => {
    e.preventDefault();
    for (const k of ['q', 'segment', 'tier', 'ownerId']) { const v = form.elements[k]?.value; if (v) f[k] = v; else delete f[k]; }
    f.page = 1; draw();
  });
  on(el, 'click', 'tr[data-id]', (e, tr) => go(`investors/${tr.dataset.id}`));
  on(el, 'click', '[data-sort]', (e, th) => { f.sort = th.dataset.sort; f.page = 1; draw(); });
  on(el, 'click', '[data-page]', (e, b) => { f.page = Number(b.dataset.page); draw(); });
  await draw();
}
