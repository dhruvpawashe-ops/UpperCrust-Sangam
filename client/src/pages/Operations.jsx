// Operations dashboard: SLA, workload per ops person, request mix and ageing.
import { useNavigate } from 'react-router-dom';
import AppShell from '../components/layout/AppShell';
import KPICard from '../components/ui/KPICard';
import Spinner from '../components/ui/Spinner';
import DataTable from '../components/ui/DataTable';
import { ChartCard, BarChart, DonutChart, GOLD, RED } from '../components/ui/Charts';
import { Empty } from '../components/ui/bits';
import { api } from '../lib/api';
import { useApi } from '../lib/useApi';
import { label, num } from '../lib/formatters';
import { C } from '../lib/theme';
import OpsDeep from '../components/analysis/OpsDeep';

export default function Operations() {
  const nav = useNavigate();
  const { data } = useApi(() => api.get('/api/analytics/ops'), []);
  if (!data) return <AppShell title="Operations"><Spinner /></AppShell>;
  const s = data.sla;
  const AGE = ['< 1 day', '1–3 days', '3–7 days', '> 7 days'];
  const aging = AGE.map((b) => data.aging.find((a) => a.bucket === b)?.n || 0);
  return (
    <AppShell title="Operations" subtitle="Ticket health — last 30 days for SLA, 90 days for ticket mix">
      <div className="cards">
        <KPICard label="SLA met" value={s.compliance === null ? '—' : `${s.compliance}%`} sub={`${num(s.within_sla)} of ${num(s.resolved)} resolved`} variant={s.compliance !== null && s.compliance < 85 ? 'red' : 'grn'} />
        <KPICard label="First response" value={s.avg_first_response_h === null ? '—' : `${s.avg_first_response_h} h`} sub="Average" />
        <KPICard label="Resolution time" value={s.avg_resolution_h === null ? '—' : `${s.avg_resolution_h} h`} sub="Average" variant="gold" />
        <KPICard label="Active" value={num(data.load.reduce((t, x) => t + x.active, 0))} sub={`${num(data.load.reduce((t, x) => t + x.overdue, 0))} overdue`} variant="amb" onClick={() => nav('/requests')} />
        <KPICard label="Reopened" value={num(s.reopens || 0)} sub="Resolved then reopened" variant={s.reopens ? 'red' : ''} />
      </div>
      <div className="g3" style={{ marginBottom: 14 }}>
        <ChartCard title="Workload by person · click to see their queue" height={240}>
          {data.load.length ? <BarChart horizontal stacked labels={data.load.map((l) => l.full_name)} format={num} onPick={(i) => nav(`/requests?assigneeId=${data.load[i].id}`)}
            datasets={[{ label: 'On time', data: data.load.map((l) => l.active - l.overdue), backgroundColor: GOLD }, { label: 'Overdue', data: data.load.map((l) => l.overdue), backgroundColor: RED }]} /> : <Empty>No operations users yet.</Empty>}
        </ChartCard>
        <ChartCard title="Open request age" height={240}>
          <BarChart labels={AGE} values={aging} format={num} colors={[C.primarySoft, GOLD, C.accent, RED]} />
        </ChartCard>
        <ChartCard title="Status mix · click to filter" height={240}>
          {data.byStatus.length ? <DonutChart labels={data.byStatus.map((x) => label(x.status))} values={data.byStatus.map((x) => x.n)} format={num} onPick={(i) => nav(`/requests?view=all&status=${data.byStatus[i].status}`)} /> : <Empty>No requests yet.</Empty>}
        </ChartCard>
      </div>
      <div className="g2">
        <DataTable title="Request types (90 days)" rows={data.byCategory} empty="No requests in 90 days."
          cols={[{ key: 'name', label: 'Type' }, { key: 'n', label: 'Raised', align: 'r', sort: true }, { key: 'active', label: 'Active', align: 'r', sort: true }, { key: 'avg_hours', label: 'Avg hours', align: 'r', sort: true, render: (r) => r.avg_hours ?? '—' }]} />
        <DataTable title="People" rows={data.load} empty="No operations users."
          cols={[{ key: 'full_name', label: 'Name' }, { key: 'active', label: 'Active', align: 'r' }, { key: 'overdue', label: 'Overdue', align: 'r', render: (r) => <span className={r.overdue ? 'neg' : ''}>{r.overdue}</span> },
            { key: 'resolved_30d', label: 'Resolved 30d', align: 'r' }, { key: 'breached_30d', label: 'Breached 30d', align: 'r', render: (r) => <span className={r.breached_30d ? 'neg' : 'pos'}>{r.breached_30d}</span> }]} />
      </div>
      <OpsDeep />
    </AppShell>
  );
}
