// SIP debits in the next 7 days, from each SIP's usual date. Anyone who bounced before gets a reminder first.
import { useNavigate } from 'react-router-dom';
import AppShell from '../../components/layout/AppShell';
import KPICard from '../../components/ui/KPICard';
import Spinner from '../../components/ui/Spinner';
import DataTable from '../../components/ui/DataTable';
import WhatsApp from '../../components/ui/WhatsApp';
import { Notice, Tier } from '../../components/ui/bits';
import { api } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { fc, num } from '../../lib/formatters';
import { useSipScope } from './useSipScope.jsx';

const first = (n) => String(n || '').split(' ')[0];
const day = (d) => new Date(d).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
const remind = (r) => `Hi ${first(r.name)}, a quick reminder that your SIP of ${fc(r.amount)} in ${r.scheme} is due on ${day(r.date)}. Please keep the balance ready in your ${r.bank || 'bank'} account. Thank you!`;

export default function SipCalendar() {
  const nav = useNavigate();
  const { q, picker, manager } = useSipScope();
  const { data } = useApi(() => api.get('/api/sips/calendar', q), [q.userId]);
  if (!data) return <AppShell title="Next 7 days"><Spinner /></AppShell>;
  const risky = data.rows.filter((r) => r.bounced_before);
  return (
    <AppShell title="Next 7 days" actions={picker}>
      {data.rows.length === 0 && <Notice>No SIP debits found for the next {data.days} days. Dates come from the last SIP report.</Notice>}
      <div className="cards c3">
        <KPICard label="Debits due" value={num(data.rows.length)} sub={fc(data.rows.reduce((a, r) => a + Number(r.amount), 0))} variant="gold" />
        <KPICard label="Bounced last time" value={num(risky.length)} sub="send these a reminder" variant="red" />
        <KPICard label="Clients" value={num(new Set(data.rows.map((r) => r.id)).size)} />
      </div>
      <DataTable title="Coming up" sub="Bounced-before first, then by date" rows={[...risky, ...data.rows.filter((r) => !r.bounced_before)]} onRowClick={(r) => nav(`/clients/${r.id}`)}
        exportCols={[{ label: 'Mobile', value: (r) => r.mobile }]}
        cols={[
          { key: 'date', label: 'Due', render: (r) => <b>{day(r.date)}</b> },
          { key: 'name', label: 'Client', render: (r) => <><b>{r.name}</b> <Tier t={r.tier} />{r.bounced_before && <div><span className="bdg bdg-red">Bounced last time</span></div>}</> },
          ...(manager ? [{ key: 'rm_name', label: 'RM' }] : []),
          { key: 'scheme', label: 'Scheme', render: (r) => <span className="small">{r.scheme}</span> },
          { key: 'amount', label: 'Amount', align: 'r', sort: true, render: (r) => fc(r.amount) },
          { key: 'bank', label: 'Bank', render: (r) => <span className="small">{r.bank}<div className="muted">{r.payment_mode}</div></span> },
          { key: 'wa', label: '', noExport: true, render: (r) => <span onClick={(e) => e.stopPropagation()}><WhatsApp mobile={r.mobile} text={remind(r)} label="Remind" /></span> },
        ]} />
    </AppShell>
  );
}
