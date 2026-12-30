// Book health → Idle money: two call lists. Clients whose money sits with us with nothing happening (no SIP, no fresh
// money, no contact), and big holders whose SIP is tiny for their size.
import { useNavigate } from 'react-router-dom';
import Spinner from '../ui/Spinner';
import KPICard from '../ui/KPICard';
import DataTable from '../ui/DataTable';
import { api } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { fc, fdate, num, pct } from '../../lib/formatters';

export default function IdleMoney() {
  const nav = useNavigate();
  const { data: d } = useApi(() => api.get('/api/insights/segments'), []);
  if (!d) return <Spinner />;
  const open = (r) => nav(`/clients/${r.id}`);
  const ratio = (r) => (r.aum ? (100 * r.sip) / r.aum : 0);
  return (<>
    <div className="cards c4">
      <KPICard label="Idle clients" value={num(d.dormant.n)} sub={`${fc(d.dormant.minAum)}+ with us, nothing happening`} variant="red" />
      <KPICard label="Their AUM" value={fc(d.dormant.aum)} sub="A top-up, SIP or review call each" variant="amb" />
      <KPICard label="Big holders, small SIP" value={num(d.gap.n)} sub={`${fc(d.gap.minAum)}+ AUM, SIP under ${d.gap.pct}% of it a month`} variant="gold" />
      <KPICard label="Their AUM" value={fc(d.gap.aum)} sub="Pitch a SIP or a step-up" />
    </div>
    <DataTable title="Idle clients" sub={`No live SIP, no fresh money this FY${d.dormant.usesTxns ? ` or in the last ${d.dormant.days} days` : ''}, and no call or meeting logged in 90 days. Biggest first.`}
      rows={d.dormant.rows} onRowClick={open} exportName="Idle clients" initialSort={{ key: 'aum', dir: 'desc' }}
      cols={[{ key: 'name', label: 'Client', sort: true, render: (r) => <><b>{r.name}</b><div className="small muted">{r.rm || 'No RM'}</div></> },
        { key: 'aum', label: 'AUM', align: 'r', sort: true, render: (r) => <b>{fc(r.aum)}</b> },
        { key: 'latest_sip_date', label: 'Last SIP', sort: true, render: (r) => (r.latest_sip_date ? fdate(r.latest_sip_date) : 'Never') },
        { key: 'last_contacted_at', label: 'Last contact', sort: true, render: (r) => (r.last_contacted_at ? fdate(r.last_contacted_at) : 'Never logged') }]} />
    <DataTable title="Big holders with a small SIP" sub="Sorted by AUM. SIP % = monthly SIP as a share of AUM."
      rows={d.gap.rows} onRowClick={open} exportName="Big holders small SIP" initialSort={{ key: 'aum', dir: 'desc' }}
      cols={[{ key: 'name', label: 'Client', sort: true, render: (r) => <><b>{r.name}</b><div className="small muted">{r.rm || 'No RM'}</div></> },
        { key: 'aum', label: 'AUM', align: 'r', sort: true, render: (r) => <b>{fc(r.aum)}</b> },
        { key: 'sip', label: 'Live SIP', align: 'r', sort: true, render: (r) => (r.sip ? fc(r.sip) : <span className="neg">None</span>) },
        { key: 'ratio', label: 'SIP %', align: 'r', sort: ratio, render: (r) => pct(ratio(r), 2) }]} />
  </>);
}
