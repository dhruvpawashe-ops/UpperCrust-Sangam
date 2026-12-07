import { get, post, patch } from '../api.js';
import { html, mount, on } from '../ui/dom.js';
import { cr, date, label, localInput, fromLocalInput } from '../ui/format.js';
import { modal, field, select, toast } from '../ui/components.js';
import { logActivity } from '../ui/actions.js';

const STAGES = ['new', 'contacted', 'meeting', 'proposal'];
const SOURCES = ['referral', 'existing_client', 'walk_in', 'seminar', 'social_media', 'website', 'cold_call', 'partner', 'other'];
const PRODUCTS = ['sip', 'lumpsum', 'elss', 'pms', 'insurance', 'fd_bonds', 'nps', 'other'];

export async function render(el) {
  let leads = [];
  const draw = async () => {
    leads = await get('/api/leads');
    mount(el, html`<div class="head"><div><h1>Leads</h1><p class="lede">Prospects who are not yet investors. Each one needs a next follow-up date.</p></div>
      <div class="actions"><button class="btn primary" data-act="new">Add lead</button></div></div>
      <div class="kanban">${STAGES.map((s) => {
        const col = leads.filter((l) => l.stage === s);
        return html`<div class="col"><h3><span>${label(s)}</span><span class="muted">${col.length}</span></h3>
          ${col.map((l) => html`<div class="card" data-id="${l.id}"><strong>${l.name}</strong>
            <div class="small muted">${label(l.source)}${l.expected_amount ? ` · ${cr(l.expected_amount)}` : ''}</div>
            <div class="small ${l.followup_overdue ? 'neg' : 'muted'}">${l.next_followup_at ? `Follow up ${date(l.next_followup_at)}` : 'No follow-up set'}</div>
            <div class="small muted">${l.owner}</div>
            <button class="btn sm" data-log-lead="${l.id}">Log interaction</button></div>`)}</div>`;
      })}</div>`);
  };

  const form = (l = {}) => html`
    <div class="row">${field('Name', html`<input name="name" required value="${l.name || ''}">`)}${field('Phone', html`<input name="phone" value="${l.phone || ''}" inputmode="tel">`)}</div>
    <div class="row">${field('Email', html`<input name="email" type="email" value="${l.email || ''}">`)}${field('City', html`<input name="city" value="${l.city || ''}">`)}</div>
    <div class="row">${field('Source', select('source', SOURCES, l.source || 'referral'))}${field('Expected amount (₹)', html`<input name="expectedAmount" data-type="number" value="${l.expected_amount || ''}">`)}</div>
    ${field('Interested in', html`<select name="productInterest" multiple size="4">${PRODUCTS.map((p) => html`<option value="${p}" ${(l.product_interest || []).includes(p) ? 'selected' : ''}>${label(p)}</option>`)}</select>`)}
    ${field('Next follow-up', html`<input type="datetime-local" name="nextFollowupAt" value="${l.next_followup_at ? localInput(new Date(l.next_followup_at)) : ''}">`)}
    ${field('Notes', html`<textarea name="notes">${l.notes || ''}</textarea>`)}`;
  const clean = (d) => ({ ...d, nextFollowupAt: fromLocalInput(d.nextFollowupAt) });

  on(el, 'click', '[data-act="new"]', async () => {
    if (await modal({ title: 'Add lead', body: form(), submitLabel: 'Add lead', onSubmit: (d) => post('/api/leads', clean(d)) })) { toast('Lead added'); draw(); }
  });
  on(el, 'click', '.card[data-id]', async (e, c) => {
    if (e.target.closest('[data-log-lead]')) return;
    const l = leads.find((x) => x.id === c.dataset.id);
    const res = await modal({ title: l.name, wide: true, submitLabel: 'Save lead',
      body: html`<div class="row">${field('Stage', select('stage', [...STAGES, 'won', 'lost'], l.stage))}${field('If lost, why', html`<input name="lostReason" value="${l.lost_reason || ''}">`)}</div>
        ${form(l)}`,
      onSubmit: (d) => patch(`/api/leads/${l.id}`, clean(d)) });
    if (res) { toast('Lead saved'); draw(); }
  });
  on(el, 'click', '[data-log-lead]', async (e, b) => {
    const l = leads.find((x) => x.id === b.dataset.logLead);
    if (await logActivity({ lead: l })) draw();
  });
  await draw();
}
