// Head / admin command centre: the whole business on one screen, every chart drills down.
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import AppShell from '../components/layout/AppShell';
import KPICard from '../components/ui/KPICard';
import Spinner from '../components/ui/Spinner';
import { Activity, AlertTriangle, BarChart3, CalendarCheck, CalendarClock, LifeBuoy, Target, Trophy, UserX } from 'lucide-react';
import Hero from '../components/ui/Hero';
import Insights from '../components/ui/Insights';
import { ChartCard, BarChart, DonutChart, GREEN, MUTED } from '../components/ui/Charts';
import { Empty, Seg } from '../components/ui/bits';

import RmDrawer from '../components/domain/RmDrawer';
import { api } from '../lib/api';
import { useApi } from '../lib/useApi';
import { ago, cr, fc, fdate, label, num, TIER_ORDER } from '../lib/formatters';
import { FEED_KINDS, TIER_COLORS } from '../lib/labels';

const sales = (r) => ['rm', 'branch_manager'].includes(r.role);

export default function Command() {
  const nav = useNavigate();
  const [rm, setRm] = useState(null);
  const [kind, setKind] = useState('');
  const [days, setDays] = useState('7');
  const [rank, setRank] = useState('aum');
  const { data, loading } = useApi(() => Promise.all([
    api.get('/api/analytics/overview'), api.get('/api/analytics/leaderboard'), api.get('/api/reviews/coverage'),
    api.get('/api/analytics/ops'), api.get('/api/contests'),
  ]), []);
  const feed = useApi(() => api.get('/api/head/feed', { days, kind: kind || undefined, limit: 80 }), [days, kind]);

  if (loading || !data) return <AppShell title="Command centre"><Spinner /></AppShell>;
  const [ov, lb, cov, ops, contests] = data;
  const b = ov.book;
  const team = lb.rows.filter(sales);
  const ranked = [...team].sort((x, y) => (y[rank] ?? 0) - (x[rank] ?? 0)).slice(0, 15);
  const RANK = { aum: ['AUM', (v) => cr(v), (v) => `₹${Number(v).toFixed(1)} Cr`], sip: ['Live SIP', (v) => v / 1e5, (v) => `₹${Number(v).toFixed(1)} L`],
    net_sales_fy: ['Net sales FY', (v) => cr(v), (v) => `₹${Number(v).toFixed(1)} Cr`], q_coverage: ['Review coverage %', (v) => v ?? 0, (v) => `${v}%`],
    discipline: ['Discipline score', (v) => v ?? 0, (v) => `${v}`], activities_30d: ['Interactions 30d', (v) => v ?? 0, num] };
  const [rLabel, rVal, rFmt] = RANK[rank];
  const covRows = [...cov.byRm].filter((r) => r.clients > 0).sort((x, y) => y.clients - x.clients);
  const qMet = covRows.reduce((s, r) => s + r.met, 0); const qAll = covRows.reduce((s, r) => s + r.clients, 0);
  const activeTickets = ops.byStatus.filter((s) => ['open', 'in_progress', 'pending_client', 'pending_amc'].includes(s.status)).reduce((s, x) => s + x.n, 0);
  const live = contests.contests.filter((c) => c.phase === 'running');
  const openRm = (id) => { const r = lb.rows.find((x) => x.id === id); if (r) setRm(r); };

  const best = (key) => [...team].sort((x, y) => (y[key] ?? -1e18) - (x[key] ?? -1e18))[0];
  const behind = covRows.filter((r) => r.clients && (100 * r.met) / r.clients < 25).length;
  const breached = ops.load.reduce((s, x) => s + x.overdue, 0);
  const oppOverdue = team.reduce((s, r) => s + (r.opp_overdue || 0), 0);
  const tiers = TIER_ORDER.map((t) => ov.tiers.find((x) => x.tier === t) || { tier: t, n: 0, aum: 0 });
  const strip = [
    ['Largest book', best('aum'), (r) => fc(r.aum)], ['Best net sales FY', best('net_sales_fy'), (r) => fc(r.net_sales_fy)],
    ['Most reviews', best('q_met'), (r) => `${num(r.q_met)} met`], ['Most active (30d)', best('activities_30d'), (r) => `${num(r.activities_30d)} calls`],
    ['Highest score', best('discipline'), (r) => `${r.discipline} / 100`],
  ];

  return (
    <AppShell title="Command centre" subtitle={`${cov.quarter.label} · ${cov.daysLeft} days left · NJ data as of ${fdate(ov.asOn)}`}
      actions={<button className="btn btn-soft hide-sm" onClick={() => nav('/contests?new=1')}><Trophy />Launch contest</button>}>
      <Hero label="Firm AUM" value={fc(b.total_aum)} sub={`${num(b.investors)} investors · ${num(b.households)} families · ${num(team.length)} RMs`}
        parts={tiers.filter((t) => t.aum > 0).map((t) => ({ key: t.tier, label: label(t.tier), value: Number(t.aum), color: TIER_COLORS[t.tier] }))}
        onPart={(p) => nav(`/clients?tier=${p.key}`)}>
        <KPICard label="Live SIP book" value={fc(b.live_sip)} sub={`${num(b.sip_investors)} SIP investors`} variant="grn" onClick={() => nav('/clients?segment=sip')} />
        <KPICard label="Net sales this FY" value={fc(b.net_sales_fy)} sub={`Open pipeline ${fc(ov.pipeline.reduce((s, p) => s + Number(p.value), 0))}`} onClick={() => nav('/todo')} />
        <KPICard label={`Reviews ${cov.quarter.code}`} value={`${qAll ? Math.round((100 * qMet) / qAll) : 0}%`} sub={`${num(qMet)} of ${num(qAll)} clients met`} variant="amb" onClick={() => nav('/reviews')} />
        <KPICard label="Service desk" value={num(activeTickets)} sub={`${breached} past SLA · SLA met ${ops.sla.compliance ?? '—'}%`} variant={breached ? 'red' : ''} onClick={() => nav('/requests')} />
      </Hero>

      <Insights title="What stands out" items={[
        lb.unassigned.investors > 0 && { icon: UserX, title: `${num(lb.unassigned.investors)} clients have no RM`, sub: `${fc(lb.unassigned.aum)} in house accounts`, onClick: () => nav('/clients?unassigned=true') },
        behind > 0 && { icon: CalendarClock, tone: 'red', title: `${behind} RMs have met under 25% of clients`, sub: `${cov.daysLeft} days left this quarter`, onClick: () => nav('/reviews') },
        breached > 0 && { icon: LifeBuoy, tone: 'red', title: `${breached} service requests past SLA`, sub: 'Open the queue', onClick: () => nav('/requests?breached=true') },
        oppOverdue > 0 && { icon: AlertTriangle, title: `${num(oppOverdue)} suggested calls overdue across the team`, sub: 'See who is behind in Team', onClick: () => nav('/team') },
        live.length === 0 && { icon: Trophy, tone: 'river', title: 'No contest running', sub: 'Launch one for SIPs, lumpsum or new accounts', onClick: () => nav('/contests?new=1') },
      ]} />

      <div className="strip" style={{ gridTemplateColumns: `repeat(${strip.length}, minmax(0, 1fr))` }}>{strip.map(([l, r, f]) => (
        <div key={l} role={r ? 'button' : undefined} onClick={() => r && setRm(r)}>
          <div className="l">{l}</div><div className="v">{r ? f(r) : '—'}</div><div className="s">{r?.full_name || ''}</div>
        </div>))}</div>

      <div className="g21">
        <ChartCard title="RM ranking" sub="Click a bar to open that RM" icon={BarChart3} height={Math.max(300, ranked.length * 26)}
          right={<select value={rank} onChange={(e) => setRank(e.target.value)} style={{ width: 'auto' }}>{Object.entries(RANK).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select>}>
          <BarChart horizontal labels={ranked.map((r) => r.full_name)} values={ranked.map((r) => rVal(r[rank]))} format={rFmt} onPick={(i) => setRm(ranked[i])} />
        </ChartCard>
        <ChartCard title="Pipeline by kind" sub="Value of open suggested calls" icon={Target} height={280}>
          <DonutChart legend="bottom" labels={ov.pipeline.map((p) => label(p.kind))} values={ov.pipeline.map((p) => Number(p.value))} format={fc}
            center={{ value: fc(ov.pipeline.reduce((s, p) => s + Number(p.value), 0)), label: 'open pipeline' }} onPick={(i) => nav(`/todo?kind=${ov.pipeline[i].kind}`)} />
        </ChartCard>
      </div>

      <div className="g2">
        <ChartCard title={`Quarterly review coverage — ${cov.quarter.code}`} sub="Met vs still to meet, per RM" icon={CalendarCheck} height={Math.max(260, covRows.length * 24)}>
          <BarChart horizontal stacked labels={covRows.map((r) => r.full_name)} format={num} onPick={(i) => openRm(covRows[i].id)}
            datasets={[{ label: 'Met', data: covRows.map((r) => r.met), backgroundColor: GREEN }, { label: 'Still to meet', data: covRows.map((r) => r.clients - r.met), backgroundColor: MUTED }]} />
        </ChartCard>
        <div className="panel" style={{ marginBottom: 0 }}>
          <div className="card-hd"><span className="chip-ico river"><Activity /></span><div><div className="t">Live activity</div><div className="s">Calls, reviews, requests and wins across the firm</div></div>
            <div className="r"><Seg options={[['1', 'Today'], ['7', '7 days'], ['30', '30 days']]} value={days} onChange={setDays} /></div></div>
          <div className="chips" style={{ marginBottom: 8 }}>
            <span className={`tag click ${!kind ? 'want' : ''}`} onClick={() => setKind('')}>All</span>
            {Object.entries(FEED_KINDS).filter(([k]) => feed.data?.counts[k]).map(([k, [, l]]) => (
              <span key={k} className={`tag click ${kind === k ? 'want' : ''}`} onClick={() => setKind(k)}>{l} · {feed.data.counts[k]}</span>))}
          </div>
          {feed.loading ? <Spinner /> : feed.data.rows.length === 0 ? <Empty>No activity in this window.</Empty> : (
            <ul className="items" style={{ maxHeight: 420, overflowY: 'auto' }}>{feed.data.rows.map((r, i) => (
              <li key={i} className={r.link ? 'click' : ''} onClick={() => r.link && nav(r.link)}>
                <div className="grow"><div className="t">{r.title}</div><div className="s">{r.actor || 'System'}{r.subject_name ? ` · ${r.subject_name}` : ''}</div></div>
                <span className="small muted">{ago(r.at)}</span>
              </li>))}</ul>
          )}
        </div>
      </div>
      {rm && <RmDrawer rm={rm} onClose={() => setRm(null)} />}
    </AppShell>
  );
}
