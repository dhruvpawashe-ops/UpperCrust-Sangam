// Transactions → Clients & funds: new versus existing clients, the funds money went into and left, and the biggest movers.
import { useNavigate } from 'react-router-dom';
import KPICard from '../ui/KPICard';
import DataTable from '../ui/DataTable';
import { fc, num, pct } from '../../lib/formatters';
import Behaviour from './Behaviour';

const clientCols = [
  { key: 'client', label: 'Client', render: (r) => <><b>{r.client}</b>{!r.investor_id && <div className="small amb">Not matched to a client</div>}<div className="small muted">{r.rm || 'No RM'}</div></> },
  { key: 'amount', label: 'Amount', align: 'r', render: (r) => <b>{fc(r.amount)}</b> },
  { key: 'n', label: 'Transactions', align: 'r', render: (r) => num(r.n) },
  { key: 'schemes', label: 'Funds', render: (r) => <span className="small">{r.schemes}</span> },
];
const fundCols = (what) => [
  { key: 'scheme', label: 'Fund', render: (r) => <b>{r.scheme}</b> },
  { key: 'amount', label: what, align: 'r', render: (r) => fc(r.amount) },
  { key: 'clients', label: 'Clients', align: 'r', render: (r) => num(r.clients) },
];

export default function People({ d, base }) {
  const nav = useNavigate();
  const c = d.clients;
  const open = (r) => r.investor_id && nav(`/clients/${r.investor_id}`);
  const total = c.new_amt + c.existing_amt;
  return (<>
    <div className="cards c4">
      <KPICard label="New clients investing" value={num(c.new_n)} sub={`${fc(c.new_amt)} fresh money`} variant="grn" />
      <KPICard label="Existing clients investing" value={num(c.existing_n)} sub={`${fc(c.existing_amt)} fresh money`} variant="gold" />
      <KPICard label="Share from new clients" value={pct(total ? (100 * c.new_amt) / total : 0, 0)} sub="Of fresh money in the period" />
      <KPICard label="Taken out by the top 10" value={fc(c.topOut.reduce((a, r) => a + r.amount, 0))} sub="Redemptions and SWP, see the list below" variant="red" />
    </div>
    <div className="g2">
      <DataTable title="Funds money went into" sub="SIP, lumpsum and NFO" flush rows={d.funds.into} cols={fundCols('Fresh money')} />
      <DataTable title="Funds money was taken from" sub="Redemptions and SWP" flush rows={d.funds.outOf} cols={fundCols('Taken out')} />
    </div>
    <DataTable title="Biggest withdrawals" sub="Clients who took the most out: worth a call. Click to open the client." rows={c.topOut} onRowClick={open} cols={clientCols} exportName="Biggest withdrawals" />
    <DataTable title="Biggest lumpsum investors" sub="Clients who put the most in as lumpsum or NFO" rows={c.topLumpsum} onRowClick={open} cols={clientCols} exportName="Biggest lumpsum investors" />
    <p className="small muted">A new client is one whose first investment in loaded NJ data falls in this period.</p>
    <Behaviour base={base} />
  </>);
}
