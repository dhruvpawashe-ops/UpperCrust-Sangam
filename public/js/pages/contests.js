import { get } from '../api.js';
import { go } from '../app.js';
import { can } from '../state.js';
import { html, mount, on } from '../ui/dom.js';
import { cr, num, date } from '../ui/format.js';
import { progress, empty } from '../ui/components.js';
import { launchContest } from '../ui/contest-form.js';

export const fmtValue = (k, v) => (v === null || v === undefined ? '—' : k.money ? cr(v) : num(v));
const daysLeft = (end) => Math.max(0, Math.round((new Date(`${end}T23:59:59+05:30`) - Date.now()) / 86400000));
const PHASE = { running: ['ok', 'Running'], upcoming: ['gold', 'Starts soon'], finishing: ['warn', 'Closing'], completed: ['', 'Finished'], cancelled: ['bad', 'Cancelled'] };

export function contestCard(k, { compact = false } = {}) {
  const [cls, txt] = PHASE[k.phase] || ['', k.phase];
  const me = k.me;
  return html`<a class="contest" href="#/contests/${k.id}" style="display:block;color:inherit;text-decoration:none">
    <div class="contest-hd"><div style="display:flex;gap:8px;align-items:center"><div class="t" style="flex:1">${k.title}</div><span class="b ${cls}">${txt}</span></div>
      <div class="m">${k.metric_label} · ${date(k.start_date)} – ${date(k.end_date)}${k.phase === 'running' ? ` · ${daysLeft(k.end_date)} days left` : ''}</div>
      ${k.prize ? html`<div class="m" style="color:#e8c84a">🏆 ${k.prize}</div>` : ''}</div>
    <div class="contest-bd">
      ${me ? html`<div style="display:flex;align-items:baseline;gap:10px;margin-bottom:8px">
        <span class="rank r${me.rank}">#${me.rank ?? '—'}</span><div style="flex:1"><div class="small muted">You</div><strong class="num">${fmtValue(k, me.value)}</strong>
        ${k.target_value ? html` <span class="small muted">of ${fmtValue(k, k.target_value)}</span>${progress(me.pct)}` : ''}</div></div>` : ''}
      ${k.top?.length && k.top.every((r) => r.value === null) ? html`<p class="small muted">Standings update when the next NJ report inside the contest period is loaded.</p>`
        : k.top?.length ? html`<ol class="podium">${(compact ? k.top.slice(0, 3) : k.top).map((r) => html`<li><span class="rank r${r.rank}">${r.rank ?? '—'}</span>
        <span style="flex:1">${r.full_name}</span><span class="num">${fmtValue(k, r.value)}</span></li>`)}</ol>`
        : html`<p class="small muted">${k.phase === 'upcoming' ? 'Standings appear once the contest starts.' : 'No results.'}</p>`}
    </div></a>`;
}

export async function render(el) {
  let data;
  const draw = async () => {
    data = await get('/api/contests');
    const live = data.contests.filter((k) => k.status === 'live');
    const past = data.contests.filter((k) => k.status !== 'live');
    mount(el, html`<div class="head"><div><p class="lede">Competitions between RMs on new SIPs, lumpsum, new accounts, reviews and more. Standings are calculated from NJ reports and Sangam records — nobody types them in.</p></div>
      <div class="actions">${can('contests.manage') ? html`<button class="btn primary" data-act="new">🏆 Launch contest</button>` : ''}</div></div>
      <h3>Running and upcoming</h3>
      ${live.length ? html`<div class="grid g3" style="margin-bottom:20px">${live.map((k) => contestCard(k))}</div>`
        : empty(can('contests.manage') ? 'No contest is running. Launch one to get the team going.' : 'No contest is running right now.')}
      ${past.length ? html`<h3>Past contests</h3><div class="grid g3">${past.map((k) => contestCard(k, { compact: true }))}</div>` : ''}`);
  };
  on(el, 'click', '[data-act="new"]', async () => { const k = await launchContest(data.metrics); if (k) go(`contests/${k.id}`); });
  await draw();
}
