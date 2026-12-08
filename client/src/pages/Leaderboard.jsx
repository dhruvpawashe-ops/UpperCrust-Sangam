// Leaderboard: every RM side by side on book, sales, momentum and effort. Everyone can see it.
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Crown, Trophy } from 'lucide-react';
import AppShell from '../components/layout/AppShell';
import Spinner from '../components/ui/Spinner';
import DataTable from '../components/ui/DataTable';
import { ChartCard, BarChart, DonutChart, GOLD, GREEN, PALETTE } from '../components/ui/Charts';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useApi } from '../lib/useApi';
import { useFilters } from '../lib/useFilters';
import { fc, fdate, num, pct } from '../lib/formatters';

const pctF = (v) => pct(v, 1);
// [key, label, format, group]
const MEASURES = [
  ['aum', 'Book (AUM)', fc, 'Book'], ['live_sip', 'Live SIP', fc, 'Book'], ['sip_clients', 'SIP clients', num, 'Book'],
  ['gain', 'Unrealised gain', fc, 'Book'], ['pms_clients', 'PMS clients', num, 'Book'], ['pms_aum', 'PMS AUM', fc, 'Book'], ['xirr', 'Client returns (XIRR)', pctF, 'Book'], ['clients', 'Clients', num, 'Book'],
  ['sips_started_fy', 'SIPs started this FY', num, 'Growth'], ['sip_added_fy', 'SIP amount started this FY', fc, 'Growth'],
  ['sips_started_90', 'SIPs started (90 days)', num, 'Growth'], ['new_clients_fy', 'New clients this FY', num, 'Growth'],
  ['fy_net_sales', 'Net sales (report FY)', fc, 'Sales'], ['fy_lumpsum', 'Lumpsum (report FY)', fc, 'Sales'],
  ['fy_sip_inflow', 'Live SIP amount (report FY)', fc, 'Sales'], ['fy_tax_sales', 'ELSS sales (report FY)', fc, 'Sales'],
  ['q_coverage', 'Quarterly reviews done %', (v) => pct(v, 0), 'Effort'], ['calls_30', 'Calls & meetings (30 days)', num, 'Effort'],
  ['won_30', 'Suggestions won (30 days)', num, 'Effort'],
];

export default function Leaderboard() {
  const nav = useNavigate();
  const { user } = useAuth();
  const [f, set] = useFilters({ by: 'aum' });
  const [group, setGroup] = useState(MEASURES.find((m) => m[0] === f.by)?.[3] || 'Book');
  const { data } = useApi(() => api.get('/api/insights/leaderboard'), []);
  const [key, label, fmt] = MEASURES.find((m) => m[0] === f.by) || MEASURES[0];
  const sorted = useMemo(() => (data ? [...data.rows].sort((a, b) => Number(b[key] ?? -1e18) - Number(a[key] ?? -1e18)) : []), [data, key]);
  if (!data) return <AppShell title="Leaderboard"><Spinner /></AppShell>;
  const me = sorted.findIndex((r) => r.id === user.id);
  const total = sorted.reduce((a, r) => a + (Number(r[key]) || 0), 0);
  const avg = sorted.length ? total / sorted.length : 0;
  const top = sorted.slice(0, 3);
  const open = (r) => nav(`/growth?userId=${r.id}`);

  return (
    <AppShell title="Leaderboard" subtitle={`All RMs · NJ report of ${fdate(data.asOn)} · sales columns are ${data.salesFy?.label || 'the report FY'}`}>
      <div className="tabs sub" style={{ marginBottom: 10 }}>
        {['Book', 'Growth', 'Sales', 'Effort'].map((g) => (
          <button key={g} className={`tab${group === g ? ' active' : ''}`} onClick={() => { setGroup(g); set({ by: MEASURES.find((m) => m[3] === g)[0] }); }}>{g}</button>))}
      </div>
      <div className="chips" style={{ marginBottom: 16 }}>
        {MEASURES.filter((m) => m[3] === group).map(([k, l]) => (
          <span key={k} className={`tag click ${k === key ? 'want' : ''}`} onClick={() => set({ by: k })}>{l}</span>))}
      </div>

      <div className="podium-row">
        {top.map((r, i) => (
          <div key={r.id} className={`pod p${i + 1}${r.id === user.id ? ' me' : ''}`} onClick={() => open(r)} role="button">
            <div className="pod-rank">{i === 0 ? <Crown /> : <Trophy />}<span>#{i + 1}</span></div>
            <div className="pod-name">{r.full_name}</div>
            <div className="pod-val">{fmt(r[key])}</div>
            <div className="pod-sub">{label}</div>
          </div>))}
        <div className="pod mine">
          <div className="pod-rank"><span>{me >= 0 ? `#${me + 1}` : '—'}</span></div>
          <div className="pod-name">{me >= 0 ? 'You' : 'Team average'}</div>
          <div className="pod-val">{me >= 0 ? fmt(sorted[me][key]) : fmt(avg)}</div>
          <div className="pod-sub">{me >= 0 ? `team average ${fmt(avg)}` : label}</div>
        </div>
      </div>

      <div className="g21">
        <ChartCard title={`${label} — every RM`} sub="Your bar is green · click a bar to open that RM's growth page" height={Math.max(300, sorted.length * 28)}>
          <BarChart horizontal labels={sorted.map((r) => r.full_name)} values={sorted.map((r) => Number(r[key]) || 0)} format={fmt}
            colors={sorted.map((r) => (r.id === user.id ? GREEN : GOLD))} onPick={(i) => open(sorted[i])} />
        </ChartCard>
        <ChartCard title="Share of the firm" sub={label} height={Math.max(300, sorted.length * 28)}>
          <DonutChart legend={false} labels={sorted.map((r) => r.full_name)} values={sorted.map((r) => Math.max(Number(r[key]) || 0, 0))} format={fmt}
            colors={sorted.map((r, i) => (r.id === user.id ? GREEN : PALETTE[i % PALETTE.length]))} center={{ value: fmt(total), label: 'all RMs' }} onPick={(i) => open(sorted[i])} />
        </ChartCard>
      </div>

      <DataTable title="All measures" sub="Click a column to sort" rows={data.rows} onRowClick={open} initialSort={{ key, dir: 'desc' }} rowClass={(r) => (r.id === user.id ? 'me' : '')}
        cols={[
          { key: 'full_name', label: 'RM', sort: true, render: (r) => <><b>{r.full_name}</b><div className="small muted">{r.branch}</div></> },
          { key: 'aum', label: 'AUM', align: 'r', sort: true, render: (r) => fc(r.aum) },
          { key: 'live_sip', label: 'Live SIP', align: 'r', sort: true, render: (r) => fc(r.live_sip) },
          { key: 'sips_started_fy', label: 'SIPs started FY', align: 'r', sort: true, render: (r) => num(r.sips_started_fy) },
          { key: 'new_clients_fy', label: 'New clients FY', align: 'r', sort: true, render: (r) => num(r.new_clients_fy) },
          { key: 'fy_net_sales', label: `Net sales ${data.salesFy?.label?.replace('FY ', '') || ''}`, align: 'r', sort: true, render: (r) => fc(r.fy_net_sales) },
          { key: 'xirr', label: 'XIRR', align: 'r', sort: true, render: (r) => pct(r.xirr, 1) },
          { key: 'q_coverage', label: 'Reviews', align: 'r', sort: true, render: (r) => pct(r.q_coverage, 0) },
          { key: 'calls_30', label: 'Calls 30d', align: 'r', sort: true, render: (r) => num(r.calls_30) },
        ]} />
    </AppShell>
  );
}
