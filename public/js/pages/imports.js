import { get, post, api } from '../api.js';
import { can } from '../state.js';
import { html, mount, on } from '../ui/dom.js';
import { cr, num, date, dateTime } from '../ui/format.js';
import { table, statusBadge, confirmBox, toast, toastError } from '../ui/components.js';

export async function render(el) {
  let staged = null;
  const draw = async () => {
    const list = await get('/api/imports');
    const latestCommitted = list.find((b) => b.status === 'committed');
    mount(el, html`<div class="head"><div><h1>NJ data imports</h1>
      <p class="lede">Upload NJ's "Business Insight Report – Financial Year Wise" every week. Sangam checks every row against the report's own totals before anything is saved, keeps each upload as a dated snapshot, and never deletes history.</p></div></div>
      ${can('imports.manage') ? html`<div class="panel" style="margin-bottom:18px"><h2>Upload a report</h2>
        <form data-upload style="display:flex;gap:10px;flex-wrap:wrap;align-items:center">
          <input type="file" name="file" accept=".xls,.xlsx" required style="width:auto">
          <button class="btn primary">Check file</button></form>
        ${staged ? preview(staged) : ''}</div>` : ''}
      <div class="panel flush"><h2>History</h2>${table([
        { label: 'Report date', render: (b) => html`<strong>${date(b.as_on_date)}</strong><div class="small muted">${b.file_name}</div>` },
        { label: 'Status', render: (b) => statusBadge(b.status) },
        { label: 'Rows', cls: 'r', render: (b) => num(b.row_count) },
        { label: 'AUM', cls: 'r', render: (b) => cr(b.summary?.totalAum) },
        { label: 'Result', render: (b) => (b.summary?.commit ? html`<span class="small">${num(b.summary.commit.created)} new · ${num(b.summary.commit.events)} changes · ${num(b.summary.commit.opportunities?.created)} new actions</span>`
          : b.errors?.length ? html`<span class="small neg">${b.errors[0]}</span>` : '') },
        { label: 'By', render: (b) => html`${b.committed_by || b.uploaded_by}<div class="small muted">${dateTime(b.committed_at || b.uploaded_at)}</div>` },
        { label: '', render: (b) => (b.status === 'validated' ? html`<button class="btn sm primary" data-commit="${b.id}">Load</button> <button class="btn sm" data-discard="${b.id}">Discard</button>`
          : b.id === latestCommitted?.id && can('users.manage') ? html`<button class="btn sm danger" data-revert="${b.id}">Undo</button>` : '') },
      ], list, { empty: 'No reports imported yet.' })}</div>`);
  };

  const preview = (s) => {
    const sm = s.summary;
    if (s.status === 'rejected') {
      return html`<div class="notice bad" style="margin-top:14px"><strong>This file was not accepted.</strong>
        <ul>${s.errors.slice(0, 15).map((e) => html`<li>${e}</li>`)}</ul></div>`;
    }
    return html`<div style="margin-top:16px">
      <div class="notice"><strong>Report of ${date(sm.asOn)} checked.</strong> All ${sm.reconciliation.length} column totals match the report's own totals.</div>
      ${s.warnings.length ? html`<div class="notice bad"><ul>${s.warnings.map((w) => html`<li>${w}</li>`)}</ul></div>` : ''}
      <div class="stat-row" style="margin-bottom:14px">
        <div class="stat"><div class="v">${num(sm.rows)}</div><div class="l">Investors</div></div>
        <div class="stat"><div class="v">${num(sm.newInvestors)}</div><div class="l">New to Sangam</div></div>
        <div class="stat"><div class="v">${cr(sm.totalAum)}</div><div class="l">Total AUM</div></div>
        <div class="stat"><div class="v">${cr(sm.liveSip)}</div><div class="l">Live SIP</div></div>
        <div class="stat"><div class="v">${cr(sm.netSalesFy)}</div><div class="l">Net sales FY</div></div>
        <div class="stat"><div class="v">${num(sm.rmCodes)}</div><div class="l">RM codes</div></div></div>
      <button class="btn gold" data-commit="${s.id}">Load this report</button> <button class="btn" data-discard="${s.id}">Discard</button></div>`;
  };

  on(el, 'submit', '[data-upload]', async (e, form) => {
    e.preventDefault();
    const fd = new FormData(); fd.append('file', form.file.files[0]);
    const btn = form.querySelector('button'); btn.disabled = true; btn.textContent = 'Checking…';
    try { staged = await api('POST', '/api/imports', fd); } catch (err) { toastError(err); }
    draw();
  });
  on(el, 'click', '[data-commit]', async (e, b) => {
    b.disabled = true; b.textContent = 'Loading…';
    try {
      const r = await post(`/api/imports/${b.dataset.commit}/commit`);
      staged = null;
      toast(`Loaded: ${num(r.investors)} investors, ${num(r.events)} changes, ${num(r.opportunities.created)} new actions for RMs`);
    } catch (err) { toastError(err); }
    draw();
  });
  on(el, 'click', '[data-discard]', async (e, b) => { await post(`/api/imports/${b.dataset.discard}/discard`); staged = null; draw(); });
  on(el, 'click', '[data-revert]', async (e, b) => {
    if (!(await confirmBox('Undo this import?', 'Investor figures go back to the previous report. Actions created by this import that nobody started are closed. Interactions, tasks and tickets are kept.', 'Undo import'))) return;
    try { await post(`/api/imports/${b.dataset.revert}/revert`); toast('Import undone'); } catch (err) { toastError(err); }
    draw();
  });
  await draw();
}
