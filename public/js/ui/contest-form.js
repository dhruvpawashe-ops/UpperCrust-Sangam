// "Launch a contest" dialog — used by the Command centre and the Contests page.
import { post } from '../api.js';
import { session } from '../state.js';
import { html } from './dom.js';
import { modal, field, select, toast } from './components.js';

const today = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);

export function launchContest(metricOptions) {
  const rms = session.directory.filter((u) => ['rm', 'branch_manager'].includes(u.role));
  return modal({
    title: 'Launch a contest', wide: true, submitLabel: 'Launch contest',
    body: html`
      ${field('Contest name', html`<input name="title" required maxlength="120" placeholder="e.g. December SIP Sprint">`)}
      <div class="row">${field('Measure', select('metric', metricOptions.map((m) => [m.code, m.label]), 'sip_gross'))}
        ${field('Target per RM (optional)', html`<input name="targetValue" data-type="number" inputmode="numeric" placeholder="e.g. 50000">`)}</div>
      <div class="row">${field('Starts', html`<input type="date" name="startDate" value="${today()}" required>`)}
        ${field('Ends', html`<input type="date" name="endDate" required min="${today()}">`)}</div>
      ${field('Prize (optional)', html`<input name="prize" maxlength="200" placeholder="e.g. ₹10,000 voucher for the winner">`)}
      ${field('Rules / description (optional)', html`<textarea name="description" maxlength="1000"></textarea>`)}
      ${field('Who competes', html`<select name="participantIds" multiple size="6">${rms.map((u) => html`<option value="${u.id}">${u.full_name}</option>`)}</select>`)}
      <p class="small muted">Leave everyone unselected to include all RMs. SIP, lumpsum and new-account figures update each time the NJ report is loaded; reviews and interactions update live.</p>`,
    onSubmit: async (d) => {
      const body = { ...d, participantIds: d.participantIds?.length ? d.participantIds : undefined };
      if (!body.targetValue) delete body.targetValue;
      const k = await post('/api/contests', body);
      toast(`Contest launched — ${k.title}`);
      return k;
    },
  });
}
