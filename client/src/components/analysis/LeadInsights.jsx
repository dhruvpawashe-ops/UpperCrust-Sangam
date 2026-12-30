// Leads, lower half: which sources win, how long a win takes, why leads are lost, and open leads stuck in one stage.
import Spinner from '../ui/Spinner';
import DataTable from '../ui/DataTable';
import { ChartCard, BarChart, GREEN, RED, GOLD } from '../ui/Charts';
import { api } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { fc, label, num, pct } from '../../lib/formatters';

export default function LeadInsights({ onOpen }) {
  const { data: d } = useApi(() => api.get('/api/leads/analysis'), []);
  if (!d) return <Spinner />;
  if (!d.sources.length) return null;
  const src = d.sources;
  return (<>
    <h3 className="sec-hdr" style={{ marginTop: 18 }}>What the pipeline says</h3>
    <div className="g2">
      <ChartCard title="Leads by source and how they ended" sub="Won, lost and still open" height={Math.max(220, src.length * 30)}>
        <BarChart horizontal stacked labels={src.map((s) => label(s.name))} format={num} datasets={[
          { label: 'Won', data: src.map((s) => s.won), backgroundColor: GREEN }, { label: 'Lost', data: src.map((s) => s.lost), backgroundColor: RED },
          { label: 'Open', data: src.map((s) => s.n - s.won - s.lost), backgroundColor: GOLD }]} />
      </ChartCard>
      <DataTable title="Sources" sub="Win rate = won out of closed leads" rows={src} initialSort={{ key: 'n', dir: 'desc' }}
        cols={[{ key: 'name', label: 'Source', sort: true, render: (r) => <b>{label(r.name)}</b> }, { key: 'n', label: 'Leads', align: 'r', sort: true },
          { key: 'winRate', label: 'Win rate', align: 'r', sort: true, render: (r) => (r.winRate === null ? '—' : pct(r.winRate, 0)) },
          { key: 'won_amt', label: 'Won value', align: 'r', sort: true, render: (r) => fc(r.won_amt) },
          { key: 'days_to_win', label: 'Days to win', align: 'r', sort: true, render: (r) => (r.days_to_win === null ? '—' : num(Math.round(r.days_to_win))) }]} />
    </div>
    <div className="g2">
      <DataTable title={`Stuck for ${d.stuckDays}+ days`} sub="Open leads that haven’t moved stage. Click to open." rows={d.stuck} onRowClick={onOpen} empty="No stuck leads."
        cols={[{ key: 'name', label: 'Lead', render: (r) => <><b>{r.name}</b><div className="small muted">{r.rm || 'No RM'}</div></> },
          { key: 'stage', label: 'Stage', render: (r) => label(r.stage) }, { key: 'amount', label: 'Expected', align: 'r', render: (r) => fc(r.amount) },
          { key: 'days', label: 'Days in stage', align: 'r', sort: true, render: (r) => <b className="neg">{r.days}</b> }]} />
      <DataTable title="Why leads were lost" rows={d.lost} empty="No lost leads yet."
        cols={[{ key: 'name', label: 'Reason' }, { key: 'n', label: 'Leads', align: 'r' }]} />
    </div>
  </>);
}
