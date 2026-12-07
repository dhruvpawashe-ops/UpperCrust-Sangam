import { get, patch, post } from '../api.js';
import { can } from '../state.js';
import { html, mount, on } from '../ui/dom.js';
import { cr, num, pct, date, dateTime, label, ago, dueIn, MODES } from '../ui/format.js';
import { table, tierBadge, statusBadge, verificationBadge, priDot, modal, field, select, toast, toastError } from '../ui/components.js';
import { logActivity, addTask, raiseTicket } from '../ui/actions.js';
import { chart, PALETTE } from '../ui/chart.js';

const TABS = ['actions', 'reviews', 'interactions', 'service', 'changes', 'profile'];

export async function render(el, { id }) {
  let tab = 'actions';
  let d;
  const load = async () => { d = await get(`/api/investors/${id}`); draw(); };

  const draw = () => {
    const i = d.investor;
    const open = d.opportunities.filter((o) => ['open', 'in_progress'].includes(o.status));
    mount(el, html`
      <div class="head"><div>
        <div class="small muted"><a href="#/investors">Investors</a> / <a href="#/households/${i.household_id}">${i.household}</a></div>
        <h1>${i.name}</h1>
        <p class="lede">${tierBadge(i.tier)} RM ${i.rm_name || 'unassigned'} · with NJ ${num(i.nj_age_years)} years
          ${i.in_latest_feed ? '' : html` · <span class="b bad">Not in latest NJ report</span>`}</p></div>
        <div class="actions">
          ${can('sales.work') ? html`<a class="btn gold" href="#/reviews/new/${i.id}">Quarterly review</a>
            <button class="btn" data-act="log">Log interaction</button>` : ''}
          <button class="btn" data-act="task">Add task</button>
          ${can('tickets.raise') ? html`<button class="btn" data-act="ticket">Raise service request</button>` : ''}
        </div></div>

      <section class="book">
        <div><div class="v">${cr(i.total_aum)}</div><div class="l">Total AUM</div><div class="d muted">Equity ${pct(i.equity_pct)} · MF ${cr(i.mf_aum)}</div></div>
        <div><div class="v">${cr(i.live_sip)}</div><div class="l">Live SIP / month</div><div class="d muted">Last SIP started ${date(i.latest_sip_date)}</div></div>
        <div><div class="v">${pct(i.xirr)}</div><div class="l">XIRR</div><div class="d muted">as on ${date(i.xirr_as_on)}</div></div>
        <div><div class="v">${cr(i.net_sales_fy)}</div><div class="l">Net sales this FY</div><div class="d muted">Invested ${cr(i.total_investment)}</div></div>
      </section>

      <div class="grid g21">
        <div>
          <div class="tabs" role="tablist">${TABS.map((t) => html`<button data-tab="${t}" class="${t === tab ? 'on' : ''}">${{
            actions: `Actions (${open.length})`, reviews: `Quarterly reviews (${d.reviews.length})`, interactions: `Interactions (${d.activities.length})`, service: `Service (${d.tickets.length})`,
            changes: 'History', profile: 'Profile' }[t]}</button>`)}</div>
          <div id="tab">${tabBody(tab)}</div>
        </div>
        <div class="grid" style="align-content:start">
          <div class="panel"><h2>Goals and gaps</h2><dl class="kv">
            <dt>Needs with gap</dt><dd>${num(i.needs_with_gap)}</dd>
            <dt>Lumpsum gap</dt><dd>${cr(i.lumpsum_gap)}</dd>
            <dt>SIP gap</dt><dd>${cr(i.sip_gap)}</dd>
            <dt>Top-up SIP</dt><dd>${cr(i.topup_sip)}</dd>
            <dt>ELSS SIP</dt><dd>${cr(i.elss_sip)}</dd>
            <dt>Tax plans this FY</dt><dd>${cr(i.tax_sales_fy)}</dd>
            <dt>E-Wealth accounts</dt><dd>${num(i.active_ewa)}</dd></dl></div>
          <div class="panel"><div class="panel-head"><h2>Products</h2><span class="right small muted">${d.products.some((p) => p.as_of) ? `as of ${date(d.products.filter((p) => p.as_of).map((p) => p.as_of).sort().pop())}` : 'not asked yet'}</span></div>
            <div class="chips">${d.products.map((p) => html`<span class="b ${p.holds ? 'ok' : p.interested ? 'gold' : ''}" title="${p.as_of ? (p.holds ? 'Has it' : p.interested ? 'Interested' : 'Does not have it') : 'Not asked yet'}">${p.holds ? '✓ ' : p.as_of ? '' : '? '}${p.name}</span>`)}</div>
            <p class="small muted" style="margin-bottom:0">✓ has it · gold = interested · ? = not asked yet</p></div>
          <div class="panel"><h2>Relationship</h2><dl class="kv">
            <dt>Last contact</dt><dd>${ago(i.last_contacted_at)}</dd>
            <dt>Last review</dt><dd>${ago(i.last_review_at)}</dd>
            <dt>Mobile</dt><dd>${i.mobile || html`<span class="muted">not captured</span>`}</dd>
            <dt>Email</dt><dd>${i.email || html`<span class="muted">not captured</span>`}</dd>
            <dt>Risk profile</dt><dd>${i.risk_profile ? label(i.risk_profile) : html`<span class="muted">not captured</span>`}</dd>
            <dt>KYC / nominee</dt><dd>${label(i.kyc_status || 'unknown')} / ${label(i.nominee_status || 'unknown')}</dd></dl></div>
          ${d.household.length > 1 ? html`<div class="panel"><h2>Family</h2><ul class="items">${d.household.map((m) => html`<li>
            <div class="grow">${m.id === i.id ? html`<strong>${m.name}</strong>` : html`<a href="#/investors/${m.id}">${m.name}</a>`}</div>
            <span class="num">${cr(m.total_aum)}</span></li>`)}</ul></div>` : ''}
          ${d.history.length > 1 ? html`<div class="panel"><h2>AUM by report</h2><div class="chart-box"><canvas id="hist"></canvas></div></div>` : ''}
        </div>
      </div>`);
    if (d.history.length > 1) {
      chart(el.querySelector('#hist'), { type: 'line', data: { labels: d.history.map((h) => date(h.as_on_date)),
        datasets: [{ label: 'AUM (₹ L)', data: d.history.map((h) => h.total_aum / 1e5), borderColor: PALETTE.gold, tension: 0.25 }] } });
    }
  };

  const tabBody = (t) => {
    if (t === 'actions') {
      return table([
        { label: '', render: (o) => priDot(o.priority) },
        { label: 'Action', render: (o) => html`<strong>${o.title}</strong><div class="small muted">${o.detail}</div>` },
        { label: 'Value', cls: 'r', render: (o) => (o.potential_value ? cr(o.potential_value) : '') },
        { label: 'Status', render: (o) => html`${statusBadge(o.status)}${o.closed_reason ? html`<div class="small muted">${o.closed_reason}</div>` : ''}` },
        { label: 'Due', render: (o) => date(o.due_date) },
        { label: '', render: (o) => (['open', 'in_progress'].includes(o.status) && can('sales.work')
          ? html`<button class="btn sm" data-opp="${o.id}">Work on it</button>` : '') },
      ], d.opportunities, { empty: 'No actions for this investor.' });
    }
    if (t === 'reviews') {
      return d.reviews.length ? html`<ul class="timeline">${d.reviews.map((r) => html`<li>
        <div><a href="#/reviews/${r.id}"><strong>${r.quarter}</strong></a> — met ${date(r.meeting_date)} by ${r.rm_name} · ${MODES[r.mode]} ${verificationBadge(r.verification)}</div>
        ${r.via_family ? html`<div class="small muted">Covered in the family meeting with ${r.primary_investor}</div>` : ''}
        <div class="small">${r.answers.discussion || ''}</div>
        ${r.answers.next_steps ? html`<div class="small muted">Next steps: ${r.answers.next_steps}</div>` : ''}
        ${r.satisfaction ? html`<div class="small ${r.satisfaction <= 2 ? 'neg' : 'muted'}">Satisfaction ${r.satisfaction}/5</div>` : ''}</li>`)}</ul>`
        : html`<div class="empty"><p>No quarterly review recorded yet.</p>${can('sales.work') ? html`<a class="btn gold" href="#/reviews/new/${d.investor.id}">Start the first review</a>` : ''}</div>`;
    }
    if (t === 'interactions') {
      return d.activities.length ? html`<ul class="timeline">${d.activities.map((a) => html`<li>
        <div><strong>${label(a.type)}</strong> — ${a.subject} ${a.outcome ? statusBadge(a.outcome) : ''}</div>
        ${a.notes ? html`<div class="small">${a.notes}</div>` : ''}
        <div class="small muted">${dateTime(a.occurred_at)} by ${a.by}${a.amount_committed ? ` · committed ${cr(a.amount_committed)}` : ''}</div></li>`)}</ul>`
        : html`<div class="empty">No interactions logged yet.</div>`;
    }
    if (t === 'service') {
      return html`${table([
        { label: 'Ticket', render: (x) => html`<a href="#/tickets/${x.id}">${x.number}</a>` },
        { label: 'Request', render: (x) => html`${x.category}<div class="small muted">${x.subject}</div>` },
        { label: 'Status', render: (x) => html`${statusBadge(x.status)} ${x.sla_breached ? html`<span class="b bad">SLA breached</span>` : ''}` },
        { label: 'Due', render: (x) => date(x.due_at) },
      ], d.tickets, { empty: 'No service requests.' })}
      <h3 style="margin-top:18px">Tasks</h3>
      ${table([
        { label: 'Task', key: 'title' }, { label: 'Owner', key: 'assignee' },
        { label: 'Status', render: (x) => statusBadge(x.status) },
        { label: 'Due', render: (x) => { const q = dueIn(x.due_at); return x.status === 'done' ? date(x.due_at) : html`<span class="${q.cls}">${q.text}</span>`; } },
      ], d.tasks, { empty: 'No tasks.' })}`;
    }
    if (t === 'changes') {
      return html`${table([
        { label: 'Report', render: (e) => date(e.as_on_date) },
        { label: 'Change', render: (e) => label(e.event_type) },
        { label: 'Amount', cls: 'r', render: (e) => (e.amount ? cr(e.amount) : '') },
      ], d.events, { empty: 'No changes detected between reports yet.' })}
      <h3 style="margin-top:18px">Snapshots</h3>
      ${table([
        { label: 'Report', render: (h) => date(h.as_on_date) },
        { label: 'AUM', cls: 'r', render: (h) => cr(h.total_aum) },
        { label: 'SIP', cls: 'r', render: (h) => cr(h.live_sip) },
        { label: 'Net investment', cls: 'r', render: (h) => cr(h.net_investment) },
        { label: 'XIRR', cls: 'r', render: (h) => pct(h.xirr) },
      ], [...d.history].reverse())}`;
    }
    const i = d.investor;
    return html`<div class="panel"><div class="panel-head"><h2>Client profile</h2>
      ${can('investors.edit') ? html`<button class="btn right" data-act="edit">Edit profile</button>` : ''}</div>
      <p class="small muted">These details are kept by UpperCrust and are never overwritten by NJ imports. Mobile, email and PAN are encrypted.</p>
      <dl class="kv">
        <dt>PAN</dt><dd>${i.pan || '—'} ${i.pan ? html`<button class="btn sm" data-act="pan">Show</button>` : ''}</dd>
        <dt>Date of birth</dt><dd>${date(i.dob)}</dd><dt>Anniversary</dt><dd>${date(i.anniversary)}</dd>
        <dt>City</dt><dd>${i.city || '—'}</dd><dt>Occupation</dt><dd>${i.occupation || '—'}</dd>
        <dt>Preferred channel</dt><dd>${i.preferred_channel ? label(i.preferred_channel) : '—'}</dd>
        <dt>Tags</dt><dd>${(i.tags || []).map((t) => html`<span class="b">${t}</span> `)}</dd>
        <dt>Notes</dt><dd>${i.profile_notes || '—'}</dd></dl></div>`;
  };

  const editProfile = () => {
    const i = d.investor;
    return modal({ title: 'Edit client profile', wide: true, submitLabel: 'Save profile',
      body: html`<div class="row">${field('Mobile', html`<input name="mobile" value="${i.mobile || ''}" inputmode="tel">`)}
        ${field('Email', html`<input name="email" type="email" value="${i.email || ''}">`)}</div>
        <div class="row">${field('PAN (leave blank to keep)', html`<input name="pan" maxlength="10" placeholder="${i.pan || ''}">`)}
        ${field('City', html`<input name="city" value="${i.city || ''}">`)}</div>
        <div class="row">${field('Date of birth', html`<input type="date" name="dob" value="${i.dob || ''}">`)}
        ${field('Anniversary', html`<input type="date" name="anniversary" value="${i.anniversary || ''}">`)}</div>
        <div class="row">${field('Risk profile', select('riskProfile', ['conservative', 'moderate', 'balanced', 'growth', 'aggressive'], i.risk_profile, { blank: '—' }))}
        ${field('Preferred channel', select('preferredChannel', ['call', 'whatsapp', 'email', 'meeting'], i.preferred_channel, { blank: '—' }))}</div>
        <div class="row">${field('KYC status', select('kycStatus', ['verified', 'registered', 'on_hold', 'rejected', 'unknown'], i.kyc_status, { blank: '—' }))}
        ${field('Nominee', select('nomineeStatus', ['registered', 'opted_out', 'pending', 'unknown'], i.nominee_status, { blank: '—' }))}</div>
        ${field('Occupation', html`<input name="occupation" value="${i.occupation || ''}">`)}
        ${field('Tags (comma separated)', html`<input name="tags" value="${(i.tags || []).join(', ')}">`)}
        ${field('Notes', html`<textarea name="profileNotes">${i.profile_notes || ''}</textarea>`)}`,
      onSubmit: async (f) => {
        const body = { ...f, tags: f.tags ? f.tags.split(',').map((s) => s.trim()).filter(Boolean) : [] };
        for (const k of ['mobile', 'email', 'city', 'dob', 'anniversary', 'riskProfile', 'preferredChannel', 'kycStatus', 'nomineeStatus', 'occupation', 'profileNotes']) {
          if (body[k] === undefined) body[k] = null;
        }
        if (!f.pan) delete body.pan;
        d = await patch(`/api/investors/${id}`, body);
        toast('Profile saved');
        return true;
      } });
  };

  on(el, 'click', '[data-tab]', (e, b) => { tab = b.dataset.tab; draw(); });
  on(el, 'click', '[data-act="log"]', async () => { if (await logActivity({ investor: d.investor })) load(); });
  on(el, 'click', '[data-act="task"]', async () => { if (await addTask({ investor: d.investor })) load(); });
  on(el, 'click', '[data-act="ticket"]', async () => { if (await raiseTicket({ investor: d.investor })) load(); });
  on(el, 'click', '[data-act="edit"]', async () => { if (await editProfile()) draw(); });
  on(el, 'click', '[data-act="pan"]', async (e, b) => {
    try { b.replaceWith(document.createTextNode((await post(`/api/investors/${id}/reveal-pan`)).pan || '')); } catch (err) { toastError(err); }
  });
  on(el, 'click', '[data-opp]', async (e, b) => {
    const o = d.opportunities.find((x) => x.id === b.dataset.opp);
    if (await logActivity({ investor: d.investor, opportunity: o })) load();
  });
  await load();
}
