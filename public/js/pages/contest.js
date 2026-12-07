import { get, post } from '../api.js';
import { can, session } from '../state.js';
import { html, mount, on } from '../ui/dom.js';
import { date, dateTime } from '../ui/format.js';
import { table, progress, modal, field, confirmBox, toast } from '../ui/components.js';
import { fmtValue } from './contests.js';

export async function render(el, { id }) {
  const draw = async () => {
    const d = await get(`/api/contests/${id}`);
    const k = d.contest;
    const nj = ['sip_gross', 'lumpsum', 'net_sales', 'new_accounts', 'aum_growth'].includes(k.metric);
    mount(el, html`<div class="head"><div><h1>${k.title}</h1>
      <p class="lede">${k.metric_label} · ${date(k.start_date)} to ${date(k.end_date)}${k.target_value ? ` · target ${fmtValue(k, k.target_value)} per RM` : ''}
        ${k.prize ? html` · 🏆 <strong>${k.prize}</strong>` : ''}</p>
      ${k.description ? html`<p class="small" style="margin-top:6px">${k.description}</p>` : ''}</div>
      <div class="actions">${can('contests.manage') && k.status === 'live' ? html`<button class="btn" data-act="finish">End now & announce</button>
        <button class="btn danger" data-act="cancel">Cancel</button>` : ''}</div></div>
      ${k.status === 'completed' ? html`<div class="notice">Finished ${dateTime(k.completed_at)}. Winner: <strong>${d.rows.filter((r) => r.rank === 1).map((r) => r.full_name).join(', ') || '—'}</strong>. Standings are frozen.</div>` : ''}
      ${k.status === 'cancelled' ? html`<div class="notice bad">Cancelled: ${k.cancel_reason}</div>` : ''}
      ${nj && k.status === 'live' ? html`<div class="notice">${d.basis ? html`Measured from the NJ report of ${date(d.basis.startDate)} to the report of ${date(d.basis.endDate)}. Updates each time a new report is loaded.`
        : 'Figures appear after the next NJ report inside the contest period is loaded.'}</div>` : ''}
      ${d.me ? html`<section class="book"><div><div class="v">#${d.me.rank ?? '—'}</div><div class="l">Your rank</div><div class="d">of ${d.rows.length}</div></div>
        <div><div class="v">${fmtValue(k, d.me.value)}</div><div class="l">Your result</div>${k.target_value ? html`<div class="d">${d.me.pct ?? 0}% of target</div>` : ''}</div>
        <div><div class="v">${fmtValue(k, d.rows[0]?.value)}</div><div class="l">Leader</div><div class="d">${d.rows[0]?.full_name || '—'}</div></div>
        <div><div class="v">${d.me.rank > 1 && d.rows[0]?.value !== null && d.me.value !== null ? fmtValue(k, d.rows[0].value - d.me.value) : '—'}</div><div class="l">Gap to the top</div></div></section>` : ''}
      <div class="panel flush"><h2>Standings</h2>${table([
        { label: '#', render: (r) => html`<span class="rank r${r.rank}">${r.rank ?? '—'}</span>` },
        { label: 'RM', render: (r) => html`<strong>${r.full_name}</strong>${r.branch ? html`<div class="small muted">${r.branch}</div>` : ''}` },
        { label: 'Result', cls: 'r', render: (r) => fmtValue(k, r.value) },
        ...(k.target_value ? [{ label: 'Progress to target', render: (r) => html`${progress(r.pct)}<span class="small muted">${r.pct ?? 0}%</span>` }] : []),
      ], d.rows, { rowAttr: (r) => (r.id === session.user.id ? 'class="me"' : ''), empty: 'No participants.' })}</div>`);
  };
  on(el, 'click', '[data-act="finish"]', async () => {
    if (!(await confirmBox('End this contest now?', 'Standings are frozen and everyone is told who won.', 'End and announce'))) return;
    await post(`/api/contests/${id}/finish`); toast('Contest ended — winners announced'); draw();
  });
  on(el, 'click', '[data-act="cancel"]', async () => {
    const ok = await modal({ title: 'Cancel contest', submitLabel: 'Cancel contest', body: field('Reason', html`<input name="reason" required>`),
      onSubmit: (f) => post(`/api/contests/${id}/cancel`, f) });
    if (ok) { toast('Contest cancelled'); draw(); }
  });
  await draw();
}
