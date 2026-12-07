import { get, patch } from '../api.js';
import { query } from '../app.js';
import { isManager, session } from '../state.js';
import { html, mount, on } from '../ui/dom.js';
import { cr, num, date, label } from '../ui/format.js';
import { table, pager, priDot, statusBadge, select, modal, field, toast, tierBadge } from '../ui/components.js';
import { logActivity } from '../ui/actions.js';

const TYPE_NAMES = {
  NEED_GAP_LUMPSUM: 'Goal gap — lumpsum', NEED_GAP_SIP: 'Goal gap — SIP', NO_SIP: 'Invested, no SIP', SIP_TOPUP: 'SIP top-up',
  ELSS_SEASON: 'Tax saving (ELSS)', WIN_BACK: 'Win back', REVIEW_DUE: 'Review due', LOW_XIRR: 'Low returns review',
  EWA_ACTIVATION: 'E-Wealth activation', SIP_STOPPED: 'SIP stopped', SIP_REDUCED: 'SIP reduced', BIG_REDEMPTION: 'Large redemption',
  WELCOME: 'Welcome new investor', MANUAL: 'Added by RM',
};

export async function render(el) {
  const f = { page: 1, pageSize: 50, status: 'open', ...query() };
  let r;
  const draw = async () => {
    r = await get('/api/opportunities', f);
    mount(el, html`
      <div class="head"><div><h1>Action centre</h1>
        <p class="lede">Sangam reads every NJ report and lists who to call and why. Items close themselves when the next report shows it happened.</p></div></div>
      <div class="filters">
        <div class="seg">${['open', 'closed'].map((s) => html`<button data-status="${s}" class="${f.status === s ? 'on' : ''}">${s === 'open' ? 'Open' : 'Closed'}</button>`)}</div>
        <form data-filters class="filters" style="margin:0">
          ${select('type', Object.entries(TYPE_NAMES), f.type, { blank: 'All types' })}
          ${select('priority', [['1', 'High'], ['2', 'Medium'], ['3', 'Low']], f.priority, { blank: 'Any priority' })}
          ${isManager() ? select('ownerId', session.directory.filter((u) => ['rm', 'branch_manager'].includes(u.role)).map((u) => [u.id, u.full_name]), f.ownerId, { blank: 'Any RM' }) : ''}
          <label style="display:flex;gap:6px;align-items:center;margin:0"><input type="checkbox" name="overdue" ${f.overdue ? 'checked' : ''} style="width:auto"> Overdue only</label>
          <button class="btn">Apply</button></form>
      </div>
      <div class="stat-row" style="margin-bottom:16px">
        <div class="stat"><div class="v">${num(r.total)}</div><div class="l">${f.status === 'open' ? 'Open' : 'Closed'} items</div></div>
        <div class="stat"><div class="v">${cr(r.value)}</div><div class="l">Potential value</div></div>
        ${f.status === 'open' ? html`<div class="stat"><div class="v neg">${num(r.overdue)}</div><div class="l">Overdue</div></div>` : ''}
        ${r.byType.slice(0, 5).map((t) => html`<div class="stat"><div class="v">${num(t.n)}</div><div class="l">${TYPE_NAMES[t.type] || label(t.type)}</div></div>`)}
      </div>
      <div class="panel flush">${table([
        { label: '', render: (o) => priDot(o.priority) },
        { label: 'Investor', render: (o) => html`<a href="#/investors/${o.investor_id}"><strong>${o.investor}</strong></a><div>${tierBadge(o.tier)}</div>` },
        { label: 'What to do', render: (o) => html`<div>${o.title}</div><div class="small muted">${o.detail}</div>` },
        { label: 'Value', cls: 'r', render: (o) => (o.potential_value ? cr(o.potential_value) : '') },
        { label: 'RM', render: (o) => o.owner || 'Unassigned' },
        { label: f.status === 'open' ? 'Due' : 'Closed', render: (o) => (f.status === 'open'
          ? html`<span class="${o.due_date < new Date().toISOString().slice(0, 10) ? 'neg' : ''}">${date(o.due_date)}</span>${o.first_action_at ? '' : html`<div class="small muted">not started</div>`}`
          : html`${statusBadge(o.status)}<div class="small muted">${o.closed_reason || ''}</div>`) },
        { label: '', render: (o) => (f.status === 'open' ? html`<div style="display:flex;gap:4px;flex-wrap:wrap">
          <button class="btn sm primary" data-log="${o.id}">Log</button>
          <button class="btn sm" data-close="${o.id}">Close</button></div>` : '') },
      ], r.rows, { empty: f.status === 'open' ? 'Nothing open. Import the latest NJ report to refresh.' : 'Nothing closed yet.' })}
      ${pager(r)}</div>`);
  };

  const find = (id) => r.rows.find((o) => o.id === id);
  on(el, 'click', '[data-status]', (e, b) => { f.status = b.dataset.status; f.page = 1; draw(); });
  on(el, 'submit', '[data-filters]', (e, form) => {
    e.preventDefault();
    for (const k of ['type', 'priority', 'ownerId']) { const v = form.elements[k]?.value; if (v) f[k] = v; else delete f[k]; }
    if (form.elements.overdue.checked) f.overdue = 1; else delete f.overdue;
    f.page = 1; draw();
  });
  on(el, 'click', '[data-page]', (e, b) => { f.page = Number(b.dataset.page); draw(); });
  on(el, 'click', '[data-log]', async (e, b) => {
    const o = find(b.dataset.log);
    if (await logActivity({ investor: { id: o.investor_id, name: o.investor }, opportunity: o })) draw();
  });
  on(el, 'click', '[data-close]', async (e, b) => {
    const o = find(b.dataset.close);
    const done = await modal({ title: `Close: ${o.title}`, submitLabel: 'Close item',
      body: html`<p class="muted">${o.investor}</p>
        ${field('Result', select('status', [['converted', 'Done / converted'], ['lost', 'Client declined'], ['dismissed', 'Not relevant']], 'converted'))}
        ${field('Reason (needed if declined or not relevant)', html`<input name="reason" maxlength="500">`)}`,
      onSubmit: (d) => patch(`/api/opportunities/${o.id}`, d) });
    if (done) { toast('Item closed'); draw(); }
  });
  await draw();
}
