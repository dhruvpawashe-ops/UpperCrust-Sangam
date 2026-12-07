import { get, post } from '../api.js';
import { query, go } from '../app.js';
import { can, isManager } from '../state.js';
import { html, mount, on } from '../ui/dom.js';
import { cr, num, date, ago, recentQuarters, MODES } from '../ui/format.js';
import { table, progress, tierBadge, verificationBadge, modal, field, select, toast } from '../ui/components.js';

export async function render(el) {
  const quarters = recentQuarters(4);
  const f = { quarter: quarters[0], tab: 'coverage', ...query() };
  const draw = async () => {
    const cov = await get('/api/reviews/coverage', { quarter: f.quarter, ownerId: f.ownerId });
    const tot = cov.byRm.reduce((a, r) => ({ clients: a.clients + r.clients, met: a.met + r.met, aum: a.aum + r.aum, aumMet: a.aumMet + r.aum_met }),
      { clients: 0, met: 0, aum: 0, aumMet: 0 });
    const pct = tot.clients ? Math.round((100 * tot.met) / tot.clients) : 0;
    const reviews = f.tab === 'log' ? await get('/api/reviews', { quarter: f.quarter, verification: f.verification }) : null;
    const tabs = [['coverage', 'Coverage'], ['log', can('reviews.verify') ? 'Meetings log & verification' : 'Meetings log']];

    mount(el, html`<div class="head"><div><h1>Quarterly reviews</h1>
      <p class="lede">Every client with money invested must be met at least once a quarter. Each meeting is recorded with a short questionnaire and a product checklist, so the client's history stays with the firm, not the RM.</p></div>
      <div class="actions">${select('quarter', quarters.map((q) => [q, q]), f.quarter)}</div></div>

      <section class="book">
        <div><div class="v">${pct}%</div><div class="l">Clients met in ${cov.quarter.label}</div><div class="d muted">${num(tot.met)} of ${num(tot.clients)}</div></div>
        <div><div class="v">${tot.aum ? Math.round((100 * tot.aumMet) / tot.aum) : 0}%</div><div class="l">of AUM covered</div><div class="d muted">${cr(tot.aumMet)} of ${cr(tot.aum)}</div></div>
        <div><div class="v">${num(tot.clients - tot.met)}</div><div class="l">Still to meet</div></div>
        <div><div class="v">${num(cov.daysLeft)}</div><div class="l">Days left in quarter</div><div class="d muted">Ends ${date(cov.quarter.end)}</div></div>
      </section>

      <div class="tabs">${tabs.map(([k, t]) => html`<button data-tab="${k}" class="${f.tab === k ? 'on' : ''}">${t}</button>`)}</div>
      ${f.tab === 'coverage' ? coverageView(cov) : logView(reviews)}`);
  };

  const coverageView = (cov) => html`
    ${isManager() ? html`<div class="panel flush" style="margin-bottom:18px"><h2>By RM</h2>${table([
      { label: 'RM', render: (r) => html`<a href="#" data-owner="${r.id}"><strong>${r.full_name}</strong></a>` },
      { label: 'Clients', cls: 'r', render: (r) => num(r.clients) },
      { label: 'Met', cls: 'r', render: (r) => num(r.met) },
      { label: 'Coverage', render: (r) => html`${progress(r.clients ? Math.round((100 * r.met) / r.clients) : 0)}<div class="small muted">${r.clients ? Math.round((100 * r.met) / r.clients) : 0}%</div>` },
      { label: 'AUM covered', cls: 'r', render: (r) => html`${cr(r.aum_met)}<div class="small muted">of ${cr(r.aum)}</div>` },
      { label: 'Meetings', cls: 'r', render: (r) => num(r.meetings) },
      { label: 'Flagged', cls: 'r', render: (r) => html`<span class="${r.flagged ? 'neg' : ''}">${num(r.flagged)}</span>` },
    ], cov.byRm, { empty: 'No clients are assigned to RMs yet.' })}</div>` : ''}
    ${cov.ownerId ? html`<div class="grid g2">
      <div class="panel flush"><div class="panel-head" style="padding:16px 20px 0"><h2>To meet (${num(cov.pending.length)})</h2><span class="right small muted">Largest first</span></div>
        ${table([
          { label: 'Client', render: (i) => html`<a href="#/investors/${i.id}"><strong>${i.name}</strong></a><div class="small muted">${i.household !== i.name ? i.household : ''}</div>` },
          { label: 'Tier', render: (i) => tierBadge(i.tier) },
          { label: 'AUM', cls: 'r', render: (i) => cr(i.total_aum) },
          { label: 'Last met', render: (i) => html`<span class="small">${ago(i.last_review_at)}</span>${i.last_met_by ? html`<div class="small muted">by ${i.last_met_by}</div>` : ''}` },
          { label: '', render: (i) => html`<button class="btn sm primary" data-start="${i.id}">Start review</button>` },
        ], cov.pending.slice(0, 300), { empty: 'Everyone has been met this quarter.' })}</div>
      <div class="panel flush"><h2>Met this quarter (${num(cov.met.length)})</h2>${table([
        { label: 'Client', render: (i) => html`<a href="#/investors/${i.id}">${i.name}</a>` },
        { label: 'AUM', cls: 'r', render: (i) => cr(i.total_aum) },
        { label: 'Met on', render: (i) => date(i.met_on) },
      ], cov.met, { empty: 'No meetings logged yet this quarter.' })}</div></div>`
    : html`<p class="muted">Choose an RM above to see their client list.</p>`}`;

  const logView = (rows) => html`
    ${can('reviews.verify') ? html`<div class="filters"><div class="seg">${[['', 'All'], ['pending', 'To verify'], ['verified', 'Verified'], ['flagged', 'Flagged']].map(([v, t]) =>
      html`<button data-ver="${v}" class="${(f.verification || '') === v ? 'on' : ''}">${t}</button>`)}</div>
      <span class="small muted">Spot-check meetings: call the client, then mark verified or flag it.</span></div>` : ''}
    <div class="panel flush">${table([
      { label: 'Met on', render: (r) => date(r.meeting_date) },
      { label: 'Client', render: (r) => html`<a href="#/reviews/${r.id}"><strong>${r.investor}</strong></a> ${tierBadge(r.tier)}${r.covered > 1 ? html`<div class="small muted">+${r.covered - 1} family member(s)</div>` : ''}` },
      { label: 'RM', key: 'rm_name' },
      { label: 'How', render: (r) => MODES[r.mode] },
      { label: 'Satisfaction', cls: 'r', render: (r) => html`<span class="${r.satisfaction <= 2 ? 'neg' : ''}">${r.satisfaction ? `${r.satisfaction}/5` : '—'}</span>` },
      { label: 'Fresh money', cls: 'r', render: (r) => (r.fresh_investment ? cr(r.fresh_investment) : '') },
      { label: 'Check', render: (r) => verificationBadge(r.verification) },
      { label: '', render: (r) => (can('reviews.verify') && r.verification === 'pending' ? html`<button class="btn sm" data-verify="${r.id}">Verify</button> <button class="btn sm danger" data-flag="${r.id}">Flag</button>` : '') },
    ], rows, { empty: 'No meetings logged in this quarter.' })}</div>`;

  on(el, 'change', 'select[name="quarter"]', (e, s) => { f.quarter = s.value; draw(); });
  on(el, 'click', '[data-tab]', (e, b) => { f.tab = b.dataset.tab; draw(); });
  on(el, 'click', '[data-owner]', (e, a) => { e.preventDefault(); f.ownerId = a.dataset.owner; draw(); });
  on(el, 'click', '[data-ver]', (e, b) => { f.verification = b.dataset.ver || undefined; draw(); });
  on(el, 'click', '[data-start]', (e, b) => go(`reviews/new/${b.dataset.start}`));
  on(el, 'click', '[data-verify]', async (e, b) => { await post(`/api/reviews/${b.dataset.verify}/verify`, { status: 'verified' }); toast('Marked verified'); draw(); });
  on(el, 'click', '[data-flag]', async (e, b) => {
    const ok = await modal({ title: 'Flag this review', submitLabel: 'Flag review',
      body: field('What is wrong? The RM will see this.', html`<textarea name="note" required></textarea>`),
      onSubmit: (d) => post(`/api/reviews/${b.dataset.flag}/verify`, { status: 'flagged', note: d.note }) });
    if (ok) { toast('Flagged — RM notified'); draw(); }
  });
  await draw();
}
