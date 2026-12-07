import { get, post } from '../api.js';
import { go } from '../app.js';
import { html, mount, on, $$ } from '../ui/dom.js';
import { cr, MODES } from '../ui/format.js';
import { tierBadge, select, toast, toastError, confirmBox } from '../ui/components.js';
import { raiseTicket } from '../ui/actions.js';

const today = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);

function question(q) {
  const name = `q_${q.code}`;
  const req = q.required ? html` <span class="neg">*</span>` : '';
  const help = q.help ? html`<div class="small muted">${q.help}</div>` : '';
  let input;
  switch (q.kind) {
    case 'textarea': input = html`<textarea name="${name}" maxlength="5000"></textarea>`; break;
    case 'amount': input = html`<input name="${name}" inputmode="numeric" placeholder="₹">`; break;
    case 'date': input = html`<input type="date" name="${name}">`; break;
    case 'select': input = select(name, q.options.map((o) => [o, o]), '', { blank: 'Choose…' }); break;
    case 'multiselect': input = html`<div class="chips">${q.options.map((o) => html`<label class="chip"><input type="checkbox" name="${name}" value="${o}"><span>${o}</span></label>`)}</div>`; break;
    case 'rating': input = html`<div class="rating">${[1, 2, 3, 4, 5].map((n) => html`<label><input type="radio" name="${name}" value="${n}"><span>${n}</span></label>`)}</div>`; break;
    case 'yesno': input = html`<div class="rating">${[['true', 'Yes'], ['false', 'No']].map(([v, t]) => html`<label><input type="radio" name="${name}" value="${v}"><span>${t}</span></label>`)}</div>`; break;
    default: input = html`<input name="${name}" maxlength="500">`;
  }
  return html`<div class="field q" data-code="${q.code}" data-kind="${q.kind}"><label>${q.prompt}${req}</label>${help}${input}</div>`;
}

function readAnswers(form, questions) {
  const out = {};
  for (const q of questions) {
    const name = `q_${q.code}`;
    if (q.kind === 'multiselect') { const v = $$(`input[name="${name}"]:checked`, form).map((i) => i.value); if (v.length) out[q.code] = v; continue; }
    if (q.kind === 'rating' || q.kind === 'yesno') {
      const c = form.querySelector(`input[name="${name}"]:checked`);
      if (c) out[q.code] = q.kind === 'rating' ? Number(c.value) : c.value === 'true';
      continue;
    }
    const v = form.elements[name]?.value.trim();
    if (v) out[q.code] = q.kind === 'amount' ? Number(v.replace(/[,₹\s]/g, '')) : v;
  }
  return out;
}

export async function render(el, { investorId }) {
  const [cfg, d] = await Promise.all([get('/api/reviews/config'), get(`/api/investors/${investorId}`)]);
  const i = d.investor;
  const held = Object.fromEntries(d.products.map((p) => [p.code, p]));
  const family = d.household.filter((m) => m.id !== i.id);
  const last = d.reviews[0];

  mount(el, html`<div class="head"><div><div class="small muted"><a href="#/reviews">Quarterly reviews</a> / <a href="#/investors/${i.id}">${i.name}</a></div>
    <h1>Quarterly review: ${i.name}</h1>
    <p class="lede">${tierBadge(i.tier)} AUM ${cr(i.total_aum)} · SIP ${cr(i.live_sip)}/month · XIRR ${i.xirr ?? '—'}%
      ${last ? html` · Last met ${last.meeting_date} by ${last.rm_name}` : ' · First recorded review'}</p></div></div>
    ${last ? html`<div class="notice"><strong>From the last review:</strong> ${last.answers.discussion || ''}
      ${last.answers.next_steps ? html`<div class="small">Agreed next steps: ${last.answers.next_steps}</div>` : ''}</div>` : ''}
    <form id="rv" novalidate>
      <div class="grid g21">
        <div class="grid" style="align-content:start">
          <div class="panel"><h2>The meeting</h2>
            <div class="row"><div class="field"><label>Date<input type="date" name="meetingDate" value="${today()}" max="${today()}" required></label></div>
              <div class="field"><label>How<select name="mode">${Object.entries(MODES).map(([k, v]) => html`<option value="${k}">${v}</option>`)}</select></label></div></div>
            <div class="row"><div class="field"><label>Where (optional)<input name="location" maxlength="200"></label></div>
              <div class="field"><label>Duration in minutes (optional)<input name="durationMin" inputmode="numeric"></label></div></div>
            ${family.length ? html`<div class="field"><label>Family members also present</label><div class="small muted">Their quarterly review is counted too.</div>
              <div class="chips">${family.map((m) => html`<label class="chip"><input type="checkbox" name="family" value="${m.id}"><span>${m.name} · ${cr(m.total_aum)}</span></label>`)}</div></div>` : ''}
          </div>
          <div class="panel"><h2>Questions</h2>${cfg.questions.map(question)}</div>
        </div>
        <div class="grid" style="align-content:start">
          <div class="panel"><h2>Products the client has</h2>
            <p class="small muted">Answer for every product. If the client doesn't have it, tick "Interested" when they want to hear more — it goes straight onto your action list.</p>
            <table class="products"><thead><tr><th>Product</th><th>Has it?</th><th>Interested</th></tr></thead><tbody>
            ${cfg.products.map((p) => { const h = held[p.code]; return html`<tr data-p="${p.code}">
              <td>${p.name}${h?.as_of ? html`<div class="small muted">last said ${h.holds ? 'yes' : 'no'}</div>` : ''}</td>
              <td><div class="yn"><label><input type="radio" name="p_${p.code}" value="yes" ${h?.as_of && h.holds ? 'checked' : ''}><span>Yes</span></label>
                <label><input type="radio" name="p_${p.code}" value="no" ${h?.as_of && !h.holds ? 'checked' : ''}><span>No</span></label></div></td>
              <td><input type="checkbox" name="i_${p.code}" ${h?.interested ? 'checked' : ''} ${h?.as_of && h.holds ? 'disabled' : ''} style="width:auto" aria-label="Interested in ${p.name}"></td></tr>`; })}
            </tbody></table></div>
          <div class="panel"><h2>Next meeting</h2><div class="field"><label>Planned date (creates a task)<input type="date" name="nextMeeting" min="${today()}"></label></div>
            <div class="notice bad" id="err" hidden></div>
            <button class="btn gold" type="submit" style="width:100%;justify-content:center">Submit review</button>
            <p class="small muted">Submitted reviews cannot be edited. Management may call the client to verify.</p></div>
        </div>
      </div></form>`);

  const form = el.querySelector('#rv');
  on(el, 'change', '.products input[type="radio"]', (e, r) => {
    const box = form.elements[`i_${r.name.slice(2)}`];
    box.disabled = r.value === 'yes'; if (box.disabled) box.checked = false;
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = el.querySelector('#err'); err.hidden = true;
    const btn = form.querySelector('button[type="submit"]');
    try {
      const unanswered = cfg.products.filter((p) => !form.querySelector(`input[name="p_${p.code}"]:checked`));
      if (unanswered.length) throw new Error(`Mark Yes or No for: ${unanswered.map((p) => p.name).join(', ')}`);
      const body = {
        investorId: i.id, meetingDate: form.meetingDate.value, mode: form.mode.value,
        location: form.location.value.trim() || undefined,
        durationMin: form.durationMin.value ? Number(form.durationMin.value) : undefined,
        familyCovered: $$('input[name="family"]:checked', form).map((x) => x.value),
        answers: readAnswers(form, cfg.questions),
        products: cfg.products.map((p) => ({ code: p.code, holds: form.querySelector(`input[name="p_${p.code}"]:checked`).value === 'yes',
          interested: form.elements[`i_${p.code}`].checked })),
        nextMeeting: form.nextMeeting.value || undefined,
      };
      btn.disabled = true;
      const r = await post('/api/reviews', body);
      toast(`Review saved${r.covered > 1 ? ` — ${r.covered} family members covered` : ''}`);
      if (r.raiseTicket && await confirmBox('Client raised a concern', 'Raise a service request so operations can fix it?', 'Raise request')) {
        await raiseTicket({ investor: i }).catch(toastError);
      }
      go(`reviews/${r.review.id}`);
    } catch (ex) { err.hidden = false; err.textContent = ex.message; btn.disabled = false; err.scrollIntoView({ block: 'center' }); }
  });
}
