import { get, token } from '../api.js';
import { go } from '../app.js';
import { isManager, session } from '../state.js';
import { html, mount, on } from '../ui/dom.js';
import { cr, num, date, ago } from '../ui/format.js';
import { table, pager, tierBadge, select, progress, toastError } from '../ui/components.js';

const STATUSES = [['missing', "Don't have it"], ['interested', 'Interested'], ['unknown', 'Not asked yet'], ['holds', 'Have it']];

export async function render(el) {
  const f = { status: 'missing', page: 1, pageSize: 50 };
  const draw = async () => {
    const scope = { ownerId: f.ownerId, tier: f.tier };
    const sum = await get('/api/crosssell/summary', scope);
    f.product ||= sum.products[0]?.code;
    const r = f.product ? await get('/api/crosssell', { ...scope, product: f.product, status: f.status, page: f.page, pageSize: f.pageSize }) : null;
    const cur = sum.products.find((p) => p.code === f.product);
    mount(el, html`<div class="head"><div><h1>Cross-sell</h1>
      <p class="lede">Built from the product checklist in every quarterly review. ${num(sum.profiled)} of ${num(sum.clients)} invested clients have been asked so far — the rest show as "not asked yet".</p></div>
      <div class="actions">
        ${isManager() ? select('ownerId', session.directory.filter((u) => ['rm', 'branch_manager'].includes(u.role)).map((u) => [u.id, u.full_name]), f.ownerId, { blank: 'All RMs' }) : ''}
        ${select('tier', ['platinum', 'gold', 'silver', 'bronze'], f.tier, { blank: 'All tiers' })}</div></div>
      ${progress(sum.clients ? Math.round((100 * sum.profiled) / sum.clients) : 0)}
      <p class="small muted" style="margin:6px 0 18px">Profiling progress: ${sum.clients ? Math.round((100 * sum.profiled) / sum.clients) : 0}% of clients have a product checklist.</p>
      <div class="prod-grid">${sum.products.map((p) => html`<button class="prod ${p.code === f.product ? 'on' : ''}" data-prod="${p.code}">
        <div class="name">${p.name}</div>
        <div class="big">${num(p.missing)}</div><div class="small">clients don't have it${p.interested ? html` · <strong>${num(p.interested)} interested</strong>` : ''}</div>
        <div class="row3"><span>${p.penetration === null ? '—' : `${p.penetration}%`} have it</span><span>${num(p.unknown)} not asked</span></div></button>`)}</div>
      ${cur ? html`<div class="panel flush">
        <div class="panel-head" style="padding:16px 20px 0"><h2>${cur.name}</h2>
          <div class="seg">${STATUSES.map(([k, t]) => html`<button data-st="${k}" class="${f.status === k ? 'on' : ''}">${t}</button>`)}</div>
          <button class="btn right" data-act="csv">Download list (CSV)</button></div>
        <p class="small muted" style="padding:0 20px">${num(r.total)} clients · ${cr(r.aum)} AUM</p>
        ${table([
          { label: 'Client', render: (x) => html`<strong>${x.name}</strong><div class="small muted">${x.household !== x.name ? x.household : ''}</div>` },
          { label: 'Tier', render: (x) => tierBadge(x.tier) },
          { label: 'RM', render: (x) => x.rm_name || 'Unassigned' },
          { label: 'AUM', cls: 'r', render: (x) => cr(x.total_aum) },
          { label: 'Answer', render: (x) => (x.as_of ? html`${x.interested ? html`<span class="b gold">Interested</span> ` : ''}<span class="small muted">as of ${date(x.as_of)}</span>` : html`<span class="small muted">Not asked</span>`) },
          { label: 'Last review', render: (x) => html`<span class="small">${ago(x.last_review_at)}</span>` },
        ], r.rows, { rowAttr: (x) => `class="click" data-id="${x.id}"`, empty: 'No clients in this list.' })}
        ${pager(r)}</div>` : ''}`);
  };
  on(el, 'click', '[data-prod]', (e, b) => { f.product = b.dataset.prod; f.page = 1; draw(); });
  on(el, 'click', '[data-st]', (e, b) => { f.status = b.dataset.st; f.page = 1; draw(); });
  on(el, 'change', 'select[name="ownerId"], select[name="tier"]', (e, s) => { f[s.name] = s.value || undefined; f.page = 1; draw(); });
  on(el, 'click', '[data-page]', (e, b) => { f.page = Number(b.dataset.page); draw(); });
  on(el, 'click', 'tr[data-id]', (e, tr) => go(`investors/${tr.dataset.id}`));
  on(el, 'click', '[data-act="csv"]', async () => {
    try {
      const qs = new URLSearchParams(Object.entries({ product: f.product, status: f.status, ownerId: f.ownerId, tier: f.tier }).filter(([, v]) => v));
      const res = await fetch(`/api/crosssell/export.csv?${qs}`, { headers: { Authorization: `Bearer ${token.get()}` } });
      if (!res.ok) throw new Error('Download failed');
      const url = URL.createObjectURL(await res.blob());
      const a = Object.assign(document.createElement('a'), { href: url, download: `cross-sell-${f.product}-${f.status}.csv` });
      a.click(); URL.revokeObjectURL(url);
    } catch (e) { toastError(e); }
  });
  await draw();
}
