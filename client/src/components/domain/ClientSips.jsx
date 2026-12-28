// A client's SIP debits from the NJ SIP reports — what went through, what bounced and why.
import DataTable from '../ui/DataTable';
import Spinner from '../ui/Spinner';
import { Empty } from '../ui/bits';
import { api } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { fc, fdate, num } from '../../lib/formatters';

export default function ClientSips({ investor }) {
  const { data } = useApi(() => api.get(`/api/sips/investor/${investor.id}`), [investor.id]);
  if (!data) return <Spinner />;
  if (!data.length) return <Empty title="No SIP debits yet">They appear once an NJ SIP report with this client is loaded.</Empty>;
  const bounced = data.filter((t) => t.status === 'cancelled');
  const paid = data.filter((t) => t.status === 'recovered');
  const badge = (t) => {
    if (t.status === 'cancelled') return <span className="bdg bdg-red">Bounced</span>;
    if (t.status === 'recovered') return <span className="bdg bdg-amb" title="The debit failed, but the client paid it within days: NJ retried it, or a one-time purchase in the same fund">Paid later</span>;
    return <span className="bdg bdg-grn">Went through</span>;
  };
  return (
    <DataTable title="SIP debits" sub={`${num(data.length)} debits · ${num(bounced.length)} bounced${paid.length ? ` · ${num(paid.length)} paid later` : ''}`} exportName={`SIPs ${investor.name}`} rows={data}
      rowClass={(t) => (t.status === 'cancelled' ? 'row-bad' : '')}
      cols={[
        { key: 'exec_date', label: 'Date', sort: true, render: (t) => fdate(t.exec_date || t.txn_date) },
        { key: 'scheme', label: 'Scheme', render: (t) => <span className="small">{t.scheme}<div className="muted">{t.trxn_type} · {t.frequency}</div></span> },
        { key: 'amount', label: 'Amount', align: 'r', sort: true, render: (t) => fc(t.amount) },
        { key: 'status', label: 'Status', render: badge },
        { key: 'reason', label: 'Reason', render: (t) => (t.reason ? <span className="small">{t.reason_group}<div className="muted">{t.reason}</div></span> : '') },
        { key: 'bank', label: 'Bank', render: (t) => <span className="small">{t.bank}<div className="muted">{t.payment_mode}</div></span> },
      ]} />
  );
}
