// Personal scorecard over any time horizon: value, change vs previous period, team average and rank.
import AppShell from '../components/layout/AppShell';
import KPICard from '../components/ui/KPICard';
import Spinner from '../components/ui/Spinner';
import { ChartCard, BarChart, LineChart, GOLD, INK } from '../components/ui/Charts';
import { Progress, Seg, Select } from '../components/ui/bits';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useApi } from '../lib/useApi';
import { useFilters } from '../lib/useFilters';
import { cr, fc, fdate, num } from '../lib/formatters';
import { HORIZONS } from '../lib/labels';

const show = (m, v) => (v === null || v === undefined ? '—' : m.money ? fc(v) : num(v));

export default function Performance() {
  const nav = useNavigate();
  const { user, isManager, salesPeople } = useAuth();
  const [f, set] = useFilters({ horizon: 'this_month' });
  const q = { horizon: f.horizon, userId: f.userId, from: f.horizon === 'custom' ? f.from : undefined, to: f.horizon === 'custom' ? f.to : undefined };
  const ready = f.horizon !== 'custom' || (f.from && f.to);
  const { data } = useApi(() => (ready ? api.get('/api/performance', q) : Promise.resolve(null)), [JSON.stringify(q)]);
  const targets = useApi(() => api.get('/api/targets'), []);
  const contests = useApi(() => api.get('/api/contests'), []);
  const who = f.userId || user.id;
  const myTargets = targets.data?.rows.find((r) => r.userId === who);
  const mine = (contests.data?.contests || []).filter((c) => c.phase === 'running' && (c.me || f.userId));
  const money = data?.metrics.filter((m) => m.money) || [];
  const counts = data?.metrics.filter((m) => !m.money) || [];

  return (
    <AppShell title={data ? (data.user.id === user.id ? 'My performance' : `Performance · ${data.user.full_name}`) : 'My performance'}
      subtitle={data ? `${data.period.label}: ${fdate(data.period.from)} – ${fdate(data.period.to)} · compared with ${fdate(data.previousPeriod.from)} – ${fdate(data.previousPeriod.to)}` : ''}>
      <div className="toolbar">
        <Seg options={[...HORIZONS, ['custom', 'Custom']]} value={f.horizon} onChange={(v) => set({ horizon: v })} />
        {f.horizon === 'custom' && <><input type="date" value={f.from || ''} onChange={(e) => set({ from: e.target.value })} style={{ width: 150 }} /><span className="muted">to</span><input type="date" value={f.to || ''} onChange={(e) => set({ to: e.target.value })} style={{ width: 150 }} /></>}
        {isManager() && <Select value={f.userId} onChange={(v) => set({ userId: v })} blank="Me" options={salesPeople.map((u) => [u.id, u.full_name])} />}
      </div>
      {!ready ? <div className="notice">Pick a start and end date.</div> : !data ? <Spinner /> : (<>
        {data.basis && <div className="notice">NJ-based figures compare reports of {fdate(data.basis.from)} and {fdate(data.basis.to)} — the closest uploads to this period.</div>}
        {!data.basis && <div className="notice">NJ-based measures (SIPs, lumpsum, AUM growth, new accounts) need two NJ reports inside the period. Activity measures are live.</div>}
        <div className="cards">
          {data.metrics.slice(0, 10).map((m) => {
            const d = m.value !== null && m.previous !== null ? m.value - m.previous : null;
            return <KPICard key={m.metric} label={m.label} value={show(m, m.value)}
              variant={d === null ? '' : d > 0 ? 'grn' : d < 0 ? 'red' : ''}
              sub={<>{d === null ? 'prev —' : `${d >= 0 ? '▲' : '▼'} ${show(m, Math.abs(d))} vs prev`}{m.rank ? ` · #${m.rank} of ${m.of}` : ''}</>} />;
          })}
        </div>
        <div className="g2" style={{ marginBottom: 14 }}>
          <ChartCard title="Money measures vs team average (₹ L)" height={240}>
            {money.every((m) => m.value === null) ? <div className="empty-sm">Fills in once two NJ reports fall inside this period.</div> : <BarChart labels={money.map((m) => m.label.replace(/ \(.*\)/, ''))} format={(v) => `₹${Number(v).toFixed(1)} L`}
              datasets={[{ label: data.user.full_name.split(' ')[0], data: money.map((m) => (m.value ?? 0) / 1e5), backgroundColor: GOLD }, { label: 'Team average', data: money.map((m) => (m.teamAvg ?? 0) / 1e5), backgroundColor: 'rgba(48,44,34,.35)' }]} />}
          </ChartCard>
          <ChartCard title="Activity measures vs team average" height={240}>
            <BarChart labels={counts.map((m) => m.label.replace(/ \(.*\)/, ''))} format={num}
              datasets={[{ label: data.user.full_name.split(' ')[0], data: counts.map((m) => m.value ?? 0), backgroundColor: GOLD }, { label: 'Team average', data: counts.map((m) => m.teamAvg ?? 0), backgroundColor: 'rgba(48,44,34,.35)' }]} />
          </ChartCard>
        </div>
        <div className="g21">
          {data.trend.length > 0 ? (
            <ChartCard title="Book across NJ reports" height={240}>
              <LineChart labels={data.trend.map((t) => fdate(t.as_on_date))} series={[{ label: 'AUM (₹ Cr)', data: data.trend.map((t) => cr(t.aum)) }, { label: 'SIP (₹ L)', data: data.trend.map((t) => t.sip / 1e5), color: INK }]}
                format={(v) => `₹${Number(v).toFixed(1)} Cr`} rightFormat={(v) => `₹${Number(v).toFixed(1)} L`} />
            </ChartCard>
          ) : <div className="panel"><div className="panel-t">Book trend</div><div className="small muted">Appears once your clients are in an NJ report.</div></div>}
          <div className="stack">
            <div className="panel">
              <div className="panel-t" style={{ display: 'flex' }}>Targets this month<span className="link" style={{ marginLeft: 'auto', fontSize: 11 }} onClick={() => nav('/growth?tab=targets')}>All →</span></div>
              {!myTargets || myTargets.metrics.every((m) => m.target === null) ? <div className="small muted" style={{ marginTop: 6 }}>No targets set for this month.</div>
                : myTargets.metrics.filter((m) => m.target !== null).map((m) => (
                  <div key={m.metric} style={{ marginTop: 8 }}><div className="small">{targets.data.metrics[m.metric]} <span className="muted">· {m.actual ?? '—'} of {m.target}</span></div><Progress value={m.pct} /></div>))}
            </div>
            <div className="panel">
              <div className="panel-t">Contests</div>
              {mine.length === 0 ? <div className="small muted" style={{ marginTop: 6 }}>Not in a running contest.</div> : mine.map((c) => (
                <div key={c.id} style={{ marginTop: 8, cursor: 'pointer' }} onClick={() => nav(`/contests/${c.id}`)}>
                  <div className="small"><b>{c.title}</b> · {c.me ? `#${c.me.rank ?? '—'} · ${c.money ? fc(c.me.value) : num(c.me.value)}` : ''}</div>
                  {c.target_value && <Progress value={c.me?.pct} />}
                </div>))}
            </div>
          </div>
        </div>
      </>)}
    </AppShell>
  );
}
