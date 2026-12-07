import { get } from '../api.js';
import { go } from '../app.js';
import { can } from '../state.js';
import { html, mount, on } from '../ui/dom.js';
import { cr, num, ago, date } from '../ui/format.js';
import { table, progress, empty } from '../ui/components.js';
import { launchContest } from '../ui/contest-form.js';
import { contestCard } from './contests.js';
import { feedRow, KIND_LABEL } from './activity.js';

export async function render(el) {
  let metricOptions = [];
  const draw = async () => {
    const [ov, lb, ops, cov, ks, feed] = await Promise.all([
      get('/api/analytics/overview'), get('/api/analytics/leaderboard'), get('/api/analytics/ops'),
      get('/api/reviews/coverage'), get('/api/contests'), get('/api/head/feed', { days: 3, limit: 30 }),
    ]);
    const b = ov.book;
    const q = cov.byRm.reduce((a, r) => ({ c: a.c + r.clients, m: a.m + r.met }), { c: 0, m: 0 });
    const qPct = q.c ? Math.round((100 * q.m) / q.c) : 0;
    const st = Object.fromEntries(ops.byStatus.map((s) => [s.status, s.n]));
    const activeTickets = ['open', 'in_progress', 'pending_client', 'pending_amc'].reduce((s, k) => s + (st[k] || 0), 0);
    const breached = ops.load.reduce((s, u) => s + u.overdue, 0);
    const overdueActions = ov.pipeline.reduce((s, p) => s + p.overdue, 0);
    const live = ks.contests.filter((k) => k.status === 'live');
    metricOptions = ks.metrics;

    mount(el, html`
      <div class="head"><div><p class="lede">${ov.asOn ? html`Book as per NJ report of <strong>${date(ov.asOn)}</strong> · loaded ${ago(ov.loadedAt)}.` : 'No NJ report loaded yet.'}</p></div>
        <div class="actions">${can('contests.manage') ? html`<button class="btn primary" data-act="contest">🏆 Launch contest</button>` : ''}
          <a class="btn" href="#/activity">👁 Activity log</a></div></div>

      <section class="book six">
        <div><div class="v">${cr(b.total_aum)}</div><div class="l">Total AUM</div><div class="d">${num(b.investors)} investors · ${num(b.households)} families</div></div>
        <div><div class="v">${cr(b.live_sip)}</div><div class="l">Live SIP / month</div><div class="d">${num(b.sip_investors)} SIP investors</div></div>
        <div><div class="v">${cr(b.net_sales_fy)}</div><div class="l">Net sales this FY</div><div class="d">SIP net ${cr(b.net_sip_sales_fy)}</div></div>
        <div class="${qPct < 30 ? 'amb' : ''}"><div class="v">${qPct}%</div><div class="l">Clients met this quarter</div><div class="d">${num(q.m)} of ${num(q.c)} · ${cov.daysLeft} days left</div></div>
        <div class="${breached ? 'red' : 'grn'}"><div class="v">${num(activeTickets)}</div><div class="l">Open service requests</div><div class="d">${breached ? `${breached} past SLA` : 'All within SLA'}</div></div>
        <div class="${overdueActions ? 'amb' : ''}"><div class="v">${num(overdueActions)}</div><div class="l">Overdue RM actions</div><div class="d">of ${num(ov.pipeline.reduce((s, p) => s + p.n, 0))} open</div></div>
      </section>

      <div class="grid g21">
        <div class="grid" style="align-content:start">
          <div class="panel flush"><div class="panel-head"><h2>RM performance</h2><a class="right" href="#/team">Full scorecard</a></div>${table([
            { label: 'RM', render: (r) => html`<strong>${r.full_name}</strong><div class="small muted">${r.branch || ''}</div>` },
            { label: 'AUM', cls: 'r', render: (r) => cr(r.aum) },
            { label: 'SIP / mo', cls: 'r', render: (r) => cr(r.sip) },
            { label: 'Net sales FY', cls: 'r', render: (r) => html`<span class="${r.net_sales_fy < 0 ? 'neg' : ''}">${cr(r.net_sales_fy)}</span>` },
            { label: 'Met this qtr', render: (r) => html`${progress(r.q_coverage)}<span class="small muted">${r.q_met}/${r.q_clients}</span>` },
            { label: 'Interactions 30d', cls: 'r', render: (r) => num(r.activities_30d) },
            { label: 'Overdue', cls: 'r', render: (r) => html`<span class="${r.opp_overdue + r.tasks_overdue ? 'neg' : ''}">${num(r.opp_overdue + r.tasks_overdue)}</span>` },
            { label: 'Discipline', cls: 'r', render: (r) => html`<strong class="${r.discipline < 40 ? 'neg' : r.discipline >= 70 ? 'pos' : ''}">${r.discipline}</strong>` },
          ], lb.rows, { rowAttr: (r) => `class="click" data-rm="${r.id}"`, empty: 'No RMs yet.' })}</div>

          <div class="panel flush"><div class="panel-head"><h2>Live activity · last 3 days</h2><a class="right" href="#/activity">Open full log</a></div>
            ${feed.rows.length ? table([
              { label: 'When', render: (r) => html`<span class="small">${ago(r.at)}</span>` },
              { label: 'Who', render: (r) => r.actor || 'Sangam' },
              { label: 'What', render: feedRow },
            ], feed.rows) : empty('Nothing logged in the last 3 days.')}</div>
        </div>

        <div class="grid" style="align-content:start">
          <div class="panel"><div class="panel-head"><h2>Live contests</h2><a class="right" href="#/contests">All contests</a></div>
            ${live.length ? html`<div class="grid">${live.slice(0, 3).map((k) => contestCard(k, { compact: true }))}</div>`
              : html`<p class="small muted">No contest running. ${can('contests.manage') ? html`<a href="#" data-act="contest">Launch one</a>` : ''}</p>`}</div>
          <div class="panel"><div class="panel-head"><h2>Service desk</h2><a class="right" href="#/ops">Details</a></div>
            <div class="stat-row" style="margin-bottom:10px">
              <div class="stat"><div class="v">${ops.sla.compliance === null ? '—' : `${ops.sla.compliance}%`}</div><div class="l">Within SLA</div></div>
              <div class="stat"><div class="v">${ops.sla.avg_resolution_h ?? '—'}h</div><div class="l">Avg resolve</div></div>
              <div class="stat"><div class="v ${breached ? 'neg' : ''}">${num(breached)}</div><div class="l">Past SLA</div></div></div>
            ${table([{ label: 'Ops', key: 'full_name' }, { label: 'Active', cls: 'r', render: (u) => num(u.active) },
              { label: 'Overdue', cls: 'r', render: (u) => html`<span class="${u.overdue ? 'neg' : ''}">${num(u.overdue)}</span>` }], ops.load, { empty: 'No operations staff yet.' })}</div>
          <div class="panel"><div class="panel-head"><h2>Quarterly reviews</h2><a class="right" href="#/reviews">Coverage</a></div>
            <ul class="items">${cov.byRm.map((r) => html`<li><div class="grow"><div class="t">${r.full_name}</div>${progress(r.clients ? Math.round((100 * r.met) / r.clients) : 0)}</div>
              <span class="small num">${r.met}/${r.clients}</span></li>`)}</ul></div>
          <div class="panel"><h2>Today's activity mix</h2><ul class="items">${Object.entries(feed.counts).map(([k, n]) => html`<li><div class="grow">${KIND_LABEL[k] || k}</div><span class="num">${num(n)}</span></li>`)}</ul>
            <p class="small muted">Last 3 days</p></div>
        </div>
      </div>`);
  };
  on(el, 'click', '[data-act="contest"]', async (e) => { e.preventDefault(); const k = await launchContest(metricOptions); if (k) go(`contests/${k.id}`); });
  on(el, 'click', 'tr[data-rm]', (e, tr) => go(`performance?userId=${tr.dataset.rm}`));
  await draw();
}
