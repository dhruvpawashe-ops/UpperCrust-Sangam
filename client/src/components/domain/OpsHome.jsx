// Home for operations: my queue, unassigned requests and SLA risk — not the sales book.
import { useNavigate } from 'react-router-dom';
import KPICard from '../ui/KPICard';
import Spinner from '../ui/Spinner';
import DataTable from '../ui/DataTable';
import { ChartCard, DonutChart, BarChart, PALETTE } from '../ui/Charts';
import { Empty, Pri, Status } from '../ui/bits';
import { api } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { dueIn, label, num } from '../../lib/formatters';

export default function OpsHome() {
  const nav = useNavigate();
  const { data } = useApi(() => Promise.all([api.get('/api/tickets', { view: 'active' }), api.get('/api/tickets', { view: 'active', mine: true })]), []);
  if (!data) return <Spinner />;
  const [all, mine] = data;
  const unassigned = all.filter((t) => !t.assignee);
  const risk = all.filter((t) => t.sla_breached || (new Date(t.due_at) - Date.now()) / 36e5 < 8).sort((a, b) => new Date(a.due_at) - new Date(b.due_at));
  const count = (rows, key) => Object.entries(rows.reduce((m, t) => ({ ...m, [t[key]]: (m[t[key]] || 0) + 1 }), {})).sort((a, b) => b[1] - a[1]);
  const byStatus = count(all, 'status'); const byCat = count(all, 'category').slice(0, 8);
  const cols = [
    { key: 'number', label: '#', render: (t) => <b>{t.number}</b> },
    { key: 'subject', label: 'Request', render: (t) => <><div>{t.subject}</div><div className="small muted">{t.category} · {t.investor || '—'}</div></> },
    { key: 'priority', label: '', render: (t) => <Pri p={t.priority} /> },
    { key: 'status', label: '', render: (t) => <Status s={t.status} /> },
    { key: 'due_at', label: 'SLA', render: (t) => <span className={t.sla_breached ? 'neg' : dueIn(t.due_at).tone}>{t.sla_breached ? 'Breached' : dueIn(t.due_at).text}</span> },
  ];
  return (<>
    <div className="cards c4">
      <KPICard label="My queue" value={num(mine.length)} variant="gold" onClick={() => nav('/requests?mine=true')} />
      <KPICard label="Unassigned" value={num(unassigned.length)} variant="amb" onClick={() => nav('/requests')} />
      <KPICard label="At SLA risk" value={num(risk.length)} sub="Breached or due within 8h" variant="red" onClick={() => nav('/requests?breached=true')} />
      <KPICard label="All active" value={num(all.length)} onClick={() => nav('/requests')} />
    </div>
    {all.length > 0 && (
      <div className="g12" style={{ marginBottom: 14 }}>
        <ChartCard title="Active by status" height={200}><DonutChart labels={byStatus.map(([s]) => label(s))} values={byStatus.map(([, n]) => n)} format={num} onPick={(i) => nav(`/requests?status=${byStatus[i][0]}`)} /></ChartCard>
        <ChartCard title="Active by request type" height={200}><BarChart horizontal labels={byCat.map(([c]) => c)} values={byCat.map(([, n]) => n)} format={num} colors={byCat.map((_, i) => PALETTE[i % PALETTE.length])} /></ChartCard>
      </div>
    )}
    <div className="g2">
      <DataTable title="My queue" rows={mine} cols={cols} onRowClick={(t) => nav(`/requests/${t.id}`)} empty={<Empty>Nothing assigned to you.</Empty>} />
      <DataTable title="At SLA risk" rows={risk.slice(0, 15)} cols={cols} onRowClick={(t) => nav(`/requests/${t.id}`)} empty={<Empty>No request is close to its SLA.</Empty>} />
    </div>
  </>);
}
