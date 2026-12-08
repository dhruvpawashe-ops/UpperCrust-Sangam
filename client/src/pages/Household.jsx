import { useNavigate, useParams } from 'react-router-dom';
import AppShell from '../components/layout/AppShell';
import KPICard from '../components/ui/KPICard';
import Spinner from '../components/ui/Spinner';
import DataTable from '../components/ui/DataTable';
import { ChartCard, DonutChart } from '../components/ui/Charts';
import { Tier } from '../components/ui/bits';
import { api } from '../lib/api';
import { useApi } from '../lib/useApi';
import { fc, num, pct } from '../lib/formatters';

export default function Household() {
  const { id } = useParams();
  const nav = useNavigate();
  const { data } = useApi(() => api.get(`/api/investors/households/${id}`), [id]);
  if (!data) return <AppShell title="Family"><Spinner /></AppShell>;
  const m = data.members;
  const tot = (k) => m.reduce((s, x) => s + Number(x[k] || 0), 0);
  return (
    <AppShell title={data.household.name} subtitle={`Family of ${m.length} · as grouped in the NJ report`}>
      <div className="cards c4">
        <KPICard label="Family AUM" value={fc(tot('total_aum'))} variant="gold" />
        <KPICard label="Family SIP" value={fc(tot('live_sip'))} variant="grn" />
        <KPICard label="Goal gap" value={fc(tot('lumpsum_gap'))} variant="amb" />
        <KPICard label="Members" value={num(m.length)} sub={[...new Set(m.map((x) => x.rm_name || 'House'))].join(', ')} />
      </div>
      <div className="g12">
        <ChartCard title="AUM by member · click to open" height={240}>
          <DonutChart labels={m.map((x) => x.name)} values={m.map((x) => Number(x.total_aum))} format={fc} legend="bottom" onPick={(i) => nav(`/clients/${m[i].id}`)} />
        </ChartCard>
        <DataTable rows={m} onRowClick={(r) => nav(`/clients/${r.id}`)}
          cols={[
            { key: 'name', label: 'Member', render: (r) => <><b>{r.name}</b> <Tier t={r.tier} /></> }, { key: 'rm_name', label: 'RM' },
            { key: 'total_aum', label: 'AUM', align: 'r', sort: true, render: (r) => fc(r.total_aum) },
            { key: 'live_sip', label: 'SIP', align: 'r', sort: true, render: (r) => fc(r.live_sip) },
            { key: 'xirr', label: 'XIRR', align: 'r', render: (r) => pct(r.xirr, 1) },
            { key: 'lumpsum_gap', label: 'Goal gap', align: 'r', render: (r) => fc(r.lumpsum_gap) },
          ]} />
      </div>
    </AppShell>
  );
}
