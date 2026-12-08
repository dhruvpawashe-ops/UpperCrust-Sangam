import { useNavigate } from 'react-router-dom';
import DataTable from '../ui/DataTable';
import { fc, pct } from '../../lib/formatters';

export default function TopClients({ b }) {
  const nav = useNavigate();
  const total = Number(b.totals.aum) || 1;
  return (
    <DataTable title="Top 10 clients" sub={`${pct(b.totals.top10Share, 0)} of the book`} rows={b.topClients} onRowClick={(r) => nav(`/clients/${r.id}`)}
      cols={[
        { key: 'name', label: 'Client', render: (r) => <b>{r.name}</b> },
        { key: 'total_aum', label: 'AUM', align: 'r', render: (r) => fc(r.total_aum) },
        { key: 'share', label: 'Share', align: 'r', render: (r) => pct((100 * r.total_aum) / total, 1) },
        { key: 'live_sip', label: 'SIP', align: 'r', render: (r) => fc(r.live_sip) },
        { key: 'xirr', label: 'XIRR', align: 'r', render: (r) => pct(r.xirr, 1) },
      ]} />
  );
}
