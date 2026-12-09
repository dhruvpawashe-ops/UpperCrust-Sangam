// The book report by report, built from every client-report upload: firm-wide or one RM.
import { ChartCard, LineChart } from '../../components/ui/Charts';
import DataTable from '../../components/ui/DataTable';
import Spinner from '../../components/ui/Spinner';
import { Notice, Select } from '../../components/ui/bits';
import { api } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { useFilters } from '../../lib/useFilters';
import { fc, fdate, num } from '../../lib/formatters';

export function TrendCharts({ points }) {
  if (!points?.length) return <Notice>No client reports uploaded yet.</Notice>;
  if (points.length < 2) return <Notice>Only one report so far ({fdate(points[0].as_on_date)}). Trends appear after the next monthly upload.</Notice>;
  const labels = points.map((p) => fdate(p.as_on_date));
  return (
    <div className="g2">
      <ChartCard title="Book (AUM) and live SIP" height={260}>
        <LineChart labels={labels} format={fc} rightFormat={fc}
          series={[{ label: 'AUM', data: points.map((p) => Number(p.aum)) }, { label: 'Live SIP', data: points.map((p) => Number(p.live_sip)) }]} />
      </ChartCard>
      <ChartCard title="Clients and SIP clients" height={260}>
        <LineChart labels={labels} format={num} rightFormat={num}
          series={[{ label: 'Clients', data: points.map((p) => p.clients) }, { label: 'SIP clients', data: points.map((p) => p.sip_clients) }]} />
      </ChartCard>
    </div>
  );
}

export default function Trends() {
  const [f, set] = useFilters({ userId: '' });
  const { data: people } = useApi(() => api.get('/api/cockpit/grid'), []);
  const { data } = useApi(() => api.get('/api/cockpit/trends', { userId: f.userId || undefined }), [f.userId]);
  const pts = data?.points || [];
  const rows = pts.map((p, i) => {
    const prev = pts[i - 1];
    return { ...p, d_aum: prev ? p.aum - prev.aum : null, d_sip: prev ? p.live_sip - prev.live_sip : null, d_clients: prev ? p.clients - prev.clients : null };
  }).reverse();
  return (
    <>
      <div className="toolbar">
        <Select value={f.userId} onChange={(v) => set({ userId: v || '' })} blank="Whole team"
          options={(people?.rows || []).map((r) => [r.id, r.full_name])} />
      </div>
      {!data ? <Spinner /> : <>
        <TrendCharts points={pts} />
        <DataTable title="Report by report" sub="Clients = people with money or a live SIP in that report" rows={rows} exportName="Book trend"
          cols={[
            { key: 'as_on_date', label: 'Report date', render: (r) => fdate(r.as_on_date) },
            { key: 'source', label: 'Report', render: (r) => (r.source === 'nj_investor_list' ? 'Investor List' : 'Business Insight') },
            { key: 'aum', label: 'AUM', align: 'r', render: (r) => fc(r.aum) },
            { key: 'd_aum', label: 'Change', align: 'r', render: (r) => (r.d_aum == null ? '—' : <span className={r.d_aum >= 0 ? 'pos' : 'neg'}>{fc(r.d_aum)}</span>) },
            { key: 'live_sip', label: 'Live SIP', align: 'r', render: (r) => fc(r.live_sip) },
            { key: 'd_sip', label: 'Change', align: 'r', render: (r) => (r.d_sip == null ? '—' : <span className={r.d_sip >= 0 ? 'pos' : 'neg'}>{fc(r.d_sip)}</span>) },
            { key: 'clients', label: 'Clients', align: 'r', render: (r) => num(r.clients) },
            { key: 'd_clients', label: 'Change', align: 'r', render: (r) => (r.d_clients == null ? '—' : num(r.d_clients)) },
            { key: 'sip_clients', label: 'SIP clients', align: 'r', render: (r) => num(r.sip_clients) },
          ]} />
      </>}
    </>
  );
}
