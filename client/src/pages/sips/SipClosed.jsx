// Clients whose SIPs closed this financial year — sorted by how much a month was lost. A call often saves them.
import { useNavigate } from 'react-router-dom';
import AppShell from '../../components/layout/AppShell';
import Spinner from '../../components/ui/Spinner';
import DataTable from '../../components/ui/DataTable';
import WhatsApp from '../../components/ui/WhatsApp';
import { Notice, Tier } from '../../components/ui/bits';
import { api } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { fc, fdate, num } from '../../lib/formatters';
import { useSipScope } from './useSipScope.jsx';

const first = (n) => String(n || '').split(' ')[0];
const text = (r) => (Number(r.live_sip) > 0
  ? `Hi ${first(r.name)}, I noticed one of your SIPs closed recently. Your other SIPs are running well — shall we restart it, maybe in a fund that suits your plans better? Happy to suggest options.`
  : `Hi ${first(r.name)}, I noticed your SIPs have stopped. Regular investing is the easiest way to reach your goals — can we talk for 10 minutes about restarting, even with a smaller amount?`);

export default function SipClosed() {
  const nav = useNavigate();
  const { q, picker, manager } = useSipScope();
  const { data } = useApi(() => api.get('/api/sips/closed', q), [q.userId]);
  if (!data) return <AppShell title="Closed SIPs"><Spinner /></AppShell>;
  const lost = data.filter((r) => Number(r.live_sip) <= 0).length;
  return (
    <AppShell title="Closed SIPs" actions={picker}>
      {data.length === 0 && <Notice>No closed SIPs this financial year in the latest NJ Investor List.</Notice>}
      {data.length > 0 && <Notice tone="amb">{num(data.length)} clients closed SIPs this FY — {num(lost)} have no SIP left at all. Start with the biggest.</Notice>}
      <DataTable title="SIPs closed this FY" rows={data} onRowClick={(r) => nav(`/clients/${r.id}`)} initialSort={{ key: 'sip_closed_fy', dir: 'desc' }}
        exportCols={[{ label: 'Mobile', value: (r) => r.mobile }]}
        cols={[
          { key: 'name', label: 'Client', render: (r) => <><b>{r.name}</b> <Tier t={r.tier} /></> },
          ...(manager ? [{ key: 'rm_name', label: 'RM' }] : []),
          { key: 'sip_closed_fy', label: 'Closed this FY', align: 'r', sort: true, render: (r) => <span className="neg">{fc(r.sip_closed_fy)}</span> },
          { key: 'sip_gross_fy', label: 'Started this FY', align: 'r', sort: true, render: (r) => fc(r.sip_gross_fy) },
          { key: 'live_sip', label: 'Still running', align: 'r', sort: true, render: (r) => (Number(r.live_sip) > 0 ? <>{fc(r.live_sip)}<div className="small muted">{num(r.live_sip_count)} SIPs</div></> : <span className="bdg bdg-red">None left</span>) },
          { key: 'mf_aum', label: 'MF AUM', align: 'r', sort: true, render: (r) => fc(r.mf_aum) },
          { key: 'latest_sip_date', label: 'Latest SIP', render: (r) => fdate(r.latest_sip_date) },
          { key: 'wa', label: '', noExport: true, render: (r) => <span onClick={(e) => e.stopPropagation()}><WhatsApp mobile={r.mobile} text={text(r)} /></span> },
        ]} />
    </AppShell>
  );
}
