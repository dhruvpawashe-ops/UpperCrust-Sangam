import { get, post } from '../api.js';
import { session, isOps, can } from '../state.js';
import { html, mount, on } from '../ui/dom.js';
import { cr, dateTime, dueIn, label, roleName } from '../ui/format.js';
import { statusBadge, priBadge, modal, field, select, toast } from '../ui/components.js';

// Which buttons each viewer sees, mirroring the server's FLOW rules.
const NEXT = {
  open: [['in_progress', 'Start work', 'worker'], ['pending_client', 'Waiting on client', 'worker'], ['pending_amc', 'Waiting on AMC/RTA', 'worker'], ['resolved', 'Resolve', 'worker'], ['cancelled', 'Cancel request', 'owner']],
  in_progress: [['pending_client', 'Waiting on client', 'worker'], ['pending_amc', 'Waiting on AMC/RTA', 'worker'], ['resolved', 'Resolve', 'worker'], ['cancelled', 'Cancel request', 'owner']],
  pending_client: [['in_progress', 'Client responded', 'worker'], ['resolved', 'Resolve', 'worker'], ['cancelled', 'Cancel request', 'owner']],
  pending_amc: [['in_progress', 'AMC responded', 'worker'], ['resolved', 'Resolve', 'worker']],
  resolved: [['closed', 'Confirm and close', 'requester'], ['in_progress', 'Reopen', 'requester']],
};
const NEEDS_NOTE = new Set(['resolved', 'cancelled']);

export async function render(el, { id }) {
  const draw = async () => {
    const { ticket: t, comments, events } = await get(`/api/tickets/${id}`);
    const me = session.user;
    const roles = new Set();
    if (t.assigned_to === me.id || ['ops_manager', 'admin'].includes(me.role)) roles.add('worker');
    if (t.raised_by === me.id || t.rm_user_id === me.id || ['ops_manager', 'admin'].includes(me.role)) { roles.add('requester'); roles.add('owner'); }
    const moves = (NEXT[t.status] || []).filter(([, , who]) => roles.has(who));
    const due = dueIn(t.due_at);
    const ops = session.directory.filter((u) => ['ops_manager', 'ops_executive'].includes(u.role));
    mount(el, html`<div class="head"><div><div class="small muted"><a href="#/tickets">Service desk</a></div>
      <h1>${t.number} · ${t.category}</h1><p class="lede">${t.subject}</p></div>
      <div class="actions">${moves.map(([s, txt]) => html`<button class="btn ${s === 'resolved' || s === 'closed' ? 'primary' : ''}" data-move="${s}">${txt}</button>`)}</div></div>
      <div class="grid g21">
        <div>
          <div class="panel" style="margin-bottom:18px"><h2>Details</h2><p>${t.description || html`<span class="muted">No details given.</span>`}</p>
            ${t.checklist ? html`<div class="notice">Operations checklist: ${t.checklist}</div>` : ''}
            ${t.resolution_note ? html`<div class="notice">Resolution: ${t.resolution_note}</div>` : ''}</div>
          <div class="panel"><h2>Conversation</h2>
            ${comments.length ? comments.map((c) => html`<div class="comment ${c.is_internal ? 'internal' : ''}">
              <div class="small muted">${c.author} · ${roleName(c.role)} · ${dateTime(c.created_at)}${c.is_internal ? ' · internal note' : ''}</div><div>${c.body}</div></div>`)
              : html`<p class="muted">No comments yet.</p>`}
            <form data-comment><div class="field"><textarea name="body" placeholder="Write an update…" required></textarea></div>
              <div style="display:flex;gap:10px;align-items:center">
                ${isOps() || me.role === 'admin' ? html`<label style="display:flex;gap:6px;align-items:center;margin:0"><input type="checkbox" name="isInternal" style="width:auto"> Internal note (hidden from sales)</label>` : ''}
                <button class="btn primary" style="margin-left:auto">Add comment</button></div></form></div>
        </div>
        <div class="grid" style="align-content:start">
          <div class="panel"><dl class="kv">
            <dt>Status</dt><dd>${statusBadge(t.status)} ${t.sla_breached ? html`<span class="b bad">SLA breached</span>` : ''}</dd>
            <dt>Priority</dt><dd>${priBadge(t.priority)}</dd>
            <dt>Due</dt><dd>${t.status === 'pending_client' ? 'Paused (waiting on client)' : ['resolved', 'closed', 'cancelled'].includes(t.status) ? dateTime(t.due_at) : html`<span class="${due.cls}">${due.text}</span>`}</dd>
            <dt>Investor</dt><dd>${t.investor_id ? html`<a href="#/investors/${t.investor_id}">${t.investor}</a>` : '—'}</dd>
            <dt>RM</dt><dd>${t.rm_name || '—'}</dd><dt>Raised by</dt><dd>${t.raised_by_name}</dd>
            <dt>Operations owner</dt><dd>${t.assignee || 'Unassigned'}</dd>
            ${t.amount ? html`<dt>Amount</dt><dd>${cr(t.amount)}</dd>` : ''}
            ${t.amc ? html`<dt>AMC</dt><dd>${t.amc}</dd>` : ''}${t.folio ? html`<dt>Folio</dt><dd>${t.folio}</dd>` : ''}
            ${t.scheme ? html`<dt>Scheme</dt><dd>${t.scheme}</dd>` : ''}
            <dt>First response</dt><dd>${dateTime(t.first_response_at)}</dd>
            ${t.sla_paused_minutes ? html`<dt>Time paused</dt><dd>${Math.round(t.sla_paused_minutes / 60)} h</dd>` : ''}
            ${t.reopen_count ? html`<dt>Reopened</dt><dd>${t.reopen_count}×</dd>` : ''}</dl>
            ${can('tickets.assign') && ['open', 'in_progress', 'pending_client', 'pending_amc'].includes(t.status) ? html`
              <form data-assign style="margin-top:12px">${field('Reassign to', select('assigneeId', ops.map((u) => [u.id, u.full_name]), t.assigned_to))}
              <button class="btn sm">Reassign</button></form>` : ''}</div>
          <div class="panel"><h2>History</h2><ul class="timeline">${events.map((e) => html`<li>
            <div>${label(e.event)}${e.to_status ? html` → ${label(e.to_status)}` : ''}</div>
            ${e.meta?.note ? html`<div class="small">${e.meta.note}</div>` : ''}
            <div class="small muted">${e.actor || 'Sangam'} · ${dateTime(e.created_at)}</div></li>`)}</ul></div>
        </div></div>`);
  };

  on(el, 'click', '[data-move]', async (e, b) => {
    const status = b.dataset.move;
    const needNote = NEEDS_NOTE.has(status) || b.textContent.trim() === 'Reopen';
    const ok = await modal({ title: b.textContent.trim(), submitLabel: b.textContent.trim(),
      body: field(needNote ? 'Note (required)' : 'Note (optional, shared with the RM)', html`<textarea name="note"></textarea>`),
      onSubmit: async (d) => { if (needNote && !d.note) throw new Error('Please add a note'); return post(`/api/tickets/${id}/transition`, { status, note: d.note }); } });
    if (ok) { toast('Updated'); draw(); }
  });
  on(el, 'submit', '[data-comment]', async (e, form) => {
    e.preventDefault();
    await post(`/api/tickets/${id}/comments`, { body: form.body.value.trim(), isInternal: !!form.isInternal?.checked });
    draw();
  });
  on(el, 'submit', '[data-assign]', async (e, form) => {
    e.preventDefault();
    await post(`/api/tickets/${id}/assign`, { assigneeId: form.assigneeId.value });
    toast('Reassigned'); draw();
  });
  await draw();
}
