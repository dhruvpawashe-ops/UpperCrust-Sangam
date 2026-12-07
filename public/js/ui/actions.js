// Reusable workflows opened from several pages.
import { get, post } from '../api.js';
import { html } from './dom.js';
import { modal, field, select, toast, investorPicker, wireInvestorPicker } from './components.js';
import { localInput, fromLocalInput } from './format.js';
import { session, isManager } from '../state.js';

const OUTCOMES = ['connected', 'not_reachable', 'interested', 'not_interested', 'follow_up', 'committed', 'completed'];

export function logActivity({ investor, opportunity, lead } = {}) {
  return modal({
    title: opportunity ? `Log action: ${opportunity.title}` : 'Log an interaction',
    submitLabel: 'Save interaction',
    body: html`
      ${lead ? html`<p class="muted">Lead: <strong>${lead.name}</strong></p>` : html`<p class="muted">Investor: <strong>${investor.name}</strong></p>`}
      <div class="row">${field('Type', select('type', ['call', 'meeting', 'whatsapp', 'email', 'review', 'note'], 'call'))}
        ${field('Outcome', select('outcome', OUTCOMES, 'connected', { blank: '—' }))}</div>
      ${field('Summary', html`<input name="subject" required maxlength="200" placeholder="e.g. Discussed SIP top-up of ₹5,000">`)}
      ${field('Notes', html`<textarea name="notes" maxlength="5000"></textarea>`)}
      <div class="row">${field('When', html`<input type="datetime-local" name="occurredAt" value="${localInput()}">`)}
        ${field('Amount committed (₹)', html`<input name="amountCommitted" data-type="number" inputmode="numeric">`)}</div>
      <h3>Follow-up (optional)</h3>
      <div class="row">${field('Next step', html`<input name="fuTitle" maxlength="200" placeholder="e.g. Send SIP form">`)}
        ${field('Due', html`<input type="datetime-local" name="fuDue">`)}</div>`,
    onSubmit: async (d) => {
      const body = {
        type: d.type, outcome: d.outcome, subject: d.subject, notes: d.notes, amountCommitted: d.amountCommitted,
        occurredAt: fromLocalInput(d.occurredAt), investorId: investor?.id, leadId: lead?.id, opportunityId: opportunity?.id,
      };
      if (d.fuTitle) {
        if (!d.fuDue) throw new Error('Pick a due date for the follow-up');
        body.followUp = { title: d.fuTitle, dueAt: fromLocalInput(d.fuDue) };
      }
      const r = await post('/api/activities', body);
      toast(r.followUp ? 'Interaction saved and follow-up task created' : 'Interaction saved');
      return r;
    },
  });
}

export function addTask({ investor } = {}) {
  const assignees = isManager() ? session.directory.filter((u) => ['rm', 'branch_manager'].includes(u.role) || u.id === session.user.id)
    : session.directory.filter((u) => u.id === session.user.id);
  return modal({
    title: 'New task', submitLabel: 'Create task',
    body: html`${investor ? html`<p class="muted">For <strong>${investor.name}</strong></p>` : ''}
      ${field('Task', html`<input name="title" required maxlength="200">`)}
      ${field('Details', html`<textarea name="description"></textarea>`)}
      <div class="row">${field('Due', html`<input type="datetime-local" name="dueAt" required>`)}
        ${field('Priority', select('priority', ['low', 'medium', 'high', 'critical'], 'medium'))}</div>
      ${field('Assign to', select('assignedTo', assignees.map((u) => [u.id, u.full_name]), session.user.id))}`,
    onSubmit: async (d) => {
      if (!d.dueAt) throw new Error('Pick a due date');
      const t = await post('/api/tasks', { ...d, dueAt: fromLocalInput(d.dueAt), investorId: investor?.id });
      toast('Task created');
      return t;
    },
  });
}

export async function raiseTicket({ investor } = {}) {
  const cats = await get('/api/tickets/categories');
  const p = modal({
    title: 'Raise a service request', submitLabel: 'Raise request', wide: true,
    body: html`
      ${investor ? html`<p class="muted">Investor: <strong>${investor.name}</strong></p>` : investorPicker()}
      <div class="row">${field('Request type', select('categoryId', cats.map((c) => [c.id, `${c.name} (${c.sla_hours} h SLA)`]), '', { blank: 'Choose…' }))}
        ${field('Priority', select('priority', ['low', 'medium', 'high', 'critical'], '', { blank: 'Default for type' }))}</div>
      ${field('Subject', html`<input name="subject" required maxlength="200">`)}
      ${field('Details for operations', html`<textarea name="description"></textarea>`)}
      <div class="row">${field('Amount (₹)', html`<input name="amount" data-type="number" inputmode="numeric">`)}
        ${field('AMC', html`<input name="amc" maxlength="100">`)}</div>
      <div class="row">${field('Folio', html`<input name="folio" maxlength="40">`)}${field('Scheme', html`<input name="scheme" maxlength="200">`)}</div>`,
    onSubmit: async (d) => {
      if (!d.categoryId) throw new Error('Choose a request type');
      const t = await post('/api/tickets', { ...d, categoryId: Number(d.categoryId), investorId: investor?.id || d.investorId || undefined });
      toast(`${t.number} raised and assigned to operations`);
      return t;
    },
  });
  if (!investor) wireInvestorPicker(document.querySelector('.modal'));
  return p;
}
