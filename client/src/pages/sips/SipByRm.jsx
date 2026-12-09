// Managers: every RM's SIP book side by side — growth, closures and how reliably their SIPs get debited.
import { useNavigate } from 'react-router-dom';
import AppShell from '../../components/layout/AppShell';
import Spinner from '../../components/ui/Spinner';
import DataTable from '../../components/ui/DataTable';
import { ChartCard, BarChart, GREEN, RED } from '../../components/ui/Charts';
import { api } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { fc, num, pct } from '../../lib/formatters';

export default function SipByRm() {
  const nav = useNavigate();
  const { data } = useApi(() => api.get('/api/sips/by-rm'), []);
  if (!data) return <AppShell title="SIPs by RM"><Spinner /></AppShell>;
  const rows = data.rows.filter((r) => r.sip_clients > 0);
  const byNet = [...rows].sort((a, b) => b.net_fy - a.net_fy);
  return (
    <AppShell title="SIPs by RM">
      <div className="g2">
        <ChartCard title="Net SIP growth this FY" sub="Started minus closed, a month" height={Math.max(240, rows.length * 26)}>
          <BarChart horizontal labels={byNet.map((r) => r.full_name)} values={byNet.map((r) => Number(r.net_fy) || 0)} format={fc}
            colors={byNet.map((r) => (r.net_fy >= 0 ? GREEN : RED))} onPick={(i) => nav(`/sips?tab=bounces&userId=${byNet[i].id}`)} />
        </ChartCard>
        <ChartCard title="Bounce rate" sub="Lower is better · last SIP report" height={Math.max(240, rows.length * 26)}>
          <BarChart horizontal labels={[...rows].sort((a, b) => (a.bounce_rate ?? 99) - (b.bounce_rate ?? 99)).map((r) => r.full_name)}
            values={[...rows].sort((a, b) => (a.bounce_rate ?? 99) - (b.bounce_rate ?? 99)).map((r) => Number(r.bounce_rate) || 0)} format={(v) => `${Number(v).toFixed(2)}%`} colors={[RED]} />
        </ChartCard>
      </div>
      <DataTable title="SIP book by RM" rows={rows} initialSort={{ key: 'live_sip', dir: 'desc' }} onRowClick={(r) => nav(`/sips?tab=overview&userId=${r.id}`)}
        cols={[
          { key: 'full_name', label: 'RM', render: (r) => <b>{r.full_name}</b> },
          { key: 'live_sip', label: 'Live SIP', align: 'r', sort: true, render: (r) => fc(r.live_sip) },
          { key: 'sip_count', label: 'SIPs', align: 'r', sort: true, render: (r) => <>{num(r.sip_count)}<div className="small muted">{num(r.sip_clients)} clients</div></> },
          { key: 'gross_fy', label: 'Started FY', align: 'r', sort: true, render: (r) => fc(r.gross_fy) },
          { key: 'closed_fy', label: 'Closed FY', align: 'r', sort: true, render: (r) => <span className="neg">{fc(r.closed_fy)}</span> },
          { key: 'net_fy', label: 'Net FY', align: 'r', sort: true, render: (r) => <span className={r.net_fy < 0 ? 'neg' : 'pos'}>{fc(r.net_fy)}</span> },
          { key: 'change_2y', label: '2-year change', align: 'r', sort: true, render: (r) => fc(r.change_2y) },
          { key: 'sip_share', label: 'SIP share of AUM', align: 'r', sort: true, render: (r) => pct(r.sip_share, 0) },
          { key: 'bounce_rate', label: 'Bounce rate', align: 'r', sort: true, render: (r) => <>{pct(r.bounce_rate, 2)}<div className="small muted">{num(r.bounced)} of {num(r.debits)}</div></> },
        ]} />
    </AppShell>
  );
}
