// Cockpit → Momentum: each RM's book report by report. Who is growing and who is slipping, and how much of the AUM
// change is new money put in rather than market movement.
import { useNavigate } from 'react-router-dom';
import Spinner from '../../components/ui/Spinner';
import KPICard from '../../components/ui/KPICard';
import DataTable from '../../components/ui/DataTable';
import Sparkline from '../../components/ui/Sparkline';
import { ChartCard, BarChart, GREEN, GOLD } from '../../components/ui/Charts';
import { Notice } from '../../components/ui/bits';
import { api } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { fc, fdate, num, pct } from '../../lib/formatters';

const delta = (c, fmt) => (!c ? '—' : <span className={c.diff >= 0 ? 'pos' : 'neg'}>{c.diff >= 0 ? '+' : '−'}{fmt(Math.abs(c.diff))}{c.pct !== null && <span className="small"> ({pct(c.pct, 1)})</span>}</span>);

export default function Momentum() {
  const nav = useNavigate();
  const { data: d } = useApi(() => api.get('/api/analytics/momentum'), []);
  if (!d) return <Spinner />;
  if (d.reports.length < 2) return <Notice>Momentum needs at least two NJ client reports. It fills in after the next upload.</Notice>;
  const rows = d.rms.filter((r) => r.aum);
  const growing = rows.filter((r) => r.aum.diff > 0).length;
  const flows = rows.reduce((s, r) => s + (r.flows || 0), 0); const market = rows.reduce((s, r) => s + (r.market || 0), 0);
  const sipUp = rows.filter((r) => r.sip?.diff > 0).length;
  const byFlow = [...rows].sort((a, b) => (b.flows || 0) - (a.flows || 0));
  return (<>
    <div className="cards c4">
      <KPICard label="RMs growing AUM" value={`${num(growing)} of ${num(rows.length)}`} sub={`${fdate(d.reports[0])} to ${fdate(d.reports.at(-1))}`} variant={growing >= rows.length / 2 ? 'grn' : 'red'} />
      <KPICard label="New money put in" value={fc(flows)} sub="Change in net investment, all RMs" variant="gold" />
      <KPICard label="Market movement" value={fc(market)} sub="The rest of the AUM change" variant={market >= 0 ? 'grn' : 'red'} />
      <KPICard label="RMs growing live SIP" value={`${num(sipUp)} of ${num(rows.length)}`} sub="Monthly SIP book up" />
    </div>
    <ChartCard title="Where each RM’s AUM change came from" sub="New money put in against market movement" height={Math.max(260, rows.length * 26)}>
      <BarChart horizontal stacked labels={byFlow.map((r) => r.name)} format={fc} datasets={[
        { label: 'New money', data: byFlow.map((r) => r.flows || 0), backgroundColor: GOLD },
        { label: 'Market', data: byFlow.map((r) => r.market || 0), backgroundColor: GREEN }]} />
    </ChartCard>
    <DataTable title="RM momentum" sub={`${d.reports.length} NJ reports. Click an RM to open their growth page.`} rows={rows} exportName="RM momentum"
      onRowClick={(r) => nav(`/growth?userId=${r.id}`)} initialSort={{ key: 'aumPct', dir: 'desc' }}
      cols={[
        { key: 'name', label: 'RM', sort: true, render: (r) => <><b>{r.name}</b><div className="small muted">{r.branch}</div></> },
        { key: 'aumNow', label: 'AUM now', align: 'r', sort: (r) => r.aum.to, render: (r) => fc(r.aum.to) },
        { key: 'aumTrend', label: 'AUM trend', render: (r) => <Sparkline values={r.series.aum} /> },
        { key: 'aumPct', label: 'AUM change', align: 'r', sort: (r) => r.aum.pct, render: (r) => delta(r.aum, fc) },
        { key: 'flows', label: 'New money', align: 'r', sort: true, render: (r) => (r.flows === null ? '—' : fc(r.flows)) },
        { key: 'sipTrend', label: 'SIP trend', render: (r) => <Sparkline values={r.series.sip} /> },
        { key: 'sipPct', label: 'Live SIP change', align: 'r', sort: (r) => r.sip?.pct, render: (r) => delta(r.sip, fc) },
        { key: 'clients', label: 'Clients change', align: 'r', sort: (r) => r.clients?.diff, render: (r) => delta(r.clients, num) },
      ]} />
    <p className="small muted">New money = change in the clients’ net investment between the first and latest report shown; market movement is the rest of the AUM change. Clients moved between RMs show as a jump for both.</p>
  </>);
}
