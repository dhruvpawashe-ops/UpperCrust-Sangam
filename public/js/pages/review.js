import { get, post } from '../api.js';
import { can } from '../state.js';
import { html, mount, on } from '../ui/dom.js';
import { cr, date, dateTime, MODES } from '../ui/format.js';
import { tierBadge, verificationBadge, modal, field, toast } from '../ui/components.js';

const show = (q, v) => {
  if (v === undefined || v === null || v === '') return html`<span class="muted">—</span>`;
  if (Array.isArray(v)) return v.join(', ');
  if (q.kind === 'amount') return cr(v);
  if (q.kind === 'rating') return `${v} / 5`;
  if (q.kind === 'yesno') return v ? 'Yes' : 'No';
  return v;
};

export async function render(el, { id }) {
  const draw = async () => {
    const { review: r, products, covered, questions } = await get(`/api/reviews/${id}`);
    const known = new Set(questions.map((q) => q.code));
    mount(el, html`<div class="head"><div><div class="small muted"><a href="#/reviews">Quarterly reviews</a> / <a href="#/investors/${r.investor_id}">${r.investor}</a></div>
      <h1>${r.investor} · ${r.quarter}</h1>
      <p class="lede">${tierBadge(r.tier)} Met ${date(r.meeting_date)} by ${r.rm_name} · ${MODES[r.mode]}${r.location ? ` · ${r.location}` : ''}${r.duration_min ? ` · ${r.duration_min} min` : ''}</p></div>
      <div class="actions">${verificationBadge(r.verification)}
        ${can('reviews.verify') && r.verification === 'pending' ? html`<button class="btn" data-v="verified">Mark verified</button><button class="btn danger" data-v="flagged">Flag</button>` : ''}</div></div>
      ${r.verification !== 'pending' ? html`<div class="notice ${r.verification === 'flagged' ? 'bad' : ''}">${r.verification === 'flagged' ? 'Flagged' : 'Verified'} by ${r.verified_by_name} on ${dateTime(r.verified_at)}${r.verification_note ? `: ${r.verification_note}` : ''}</div>` : ''}
      <div class="grid g21">
        <div class="panel"><h2>What was discussed</h2><dl class="qa">
          ${questions.filter((q) => r.answers[q.code] !== undefined).map((q) => html`<dt>${q.prompt}</dt><dd>${show(q, r.answers[q.code])}</dd>`)}
          ${Object.keys(r.answers).filter((k) => !known.has(k)).map((k) => html`<dt>${k}</dt><dd>${String(r.answers[k])}</dd>`)}</dl>
          ${r.next_meeting ? html`<p class="small muted">Next meeting planned for ${date(r.next_meeting)}.</p>` : ''}</div>
        <div class="grid" style="align-content:start">
          <div class="panel"><h2>Products</h2><ul class="items">${products.map((p) => html`<li><div class="grow">${p.name}</div>
            ${p.holds ? html`<span class="b ok">Has it</span>` : p.interested ? html`<span class="b gold">Interested</span>` : html`<span class="b">No</span>`}</li>`)}</ul></div>
          <div class="panel"><h2>Clients covered</h2><ul class="items">${covered.map((c) => html`<li><a href="#/investors/${c.id}">${c.name}</a></li>`)}</ul></div>
        </div></div>`);
  };
  on(el, 'click', '[data-v]', async (e, b) => {
    const status = b.dataset.v;
    if (status === 'verified') { await post(`/api/reviews/${id}/verify`, { status }); toast('Marked verified'); return draw(); }
    const ok = await modal({ title: 'Flag this review', submitLabel: 'Flag review', body: field('What is wrong? The RM will see this.', html`<textarea name="note"></textarea>`),
      onSubmit: (d) => post(`/api/reviews/${id}/verify`, { status, note: d.note }) });
    if (ok) { toast('Flagged — RM notified'); draw(); }
  });
  await draw();
}
