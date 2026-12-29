// Transactions → Clients & funds, lower half: money taken out soon after it was put in, and each RM's money in,
// money out and how much of what came in stayed.
import Spinner from '../ui/Spinner';
import DataTable from '../ui/DataTable';
import { ChartCard, BarChart, RED, GOLD, INK } from '../ui/Charts';
import { fc, num, pct } from '../../lib/formatters';
import useDeep from './useDeep';

const rmCols = [
  { key: 'rm', label: 'RM', sort: true, render: (r) => <b>{r.rm}</b> },
  { key: 'fresh', label: 'Fresh money', align: 'r', sort: true, render: (r) => fc(r.fresh) },
  { key: 'sip', label: 'of which SIP', align: 'r', sort: true, render: (r) => <span className="muted">{fc(r.sip)}</span> },
  { key: 'out', label: 'Taken out', align: 'r', sort: true, render: (r) => <span className="neg">{fc(r.out)}</span> },
  { key: 'net', label: 'Net', align: 'r', sort: true, render: (r) => <b className={r.net >= 0 ? 'pos' : 'neg'}>{fc(r.net)}</b> },
  { key: 'kept', label: 'Kept of ₹100 in', align: 'r', sort: true, render: (r) => (r.kept === null ? '—' : <b className={r.kept >= 60 ? 'pos' : r.kept >= 30 ? 'amb' : 'neg'}>₹{Math.round(r.kept)}</b>) },
  { key: 'investors', label: 'Investing clients', align: 'r', sort: true, render: (r) => num(r.investors) },
  { key: 'withdrawers', label: 'Withdrawing clients', align: 'r', sort: true, render: (r) => num(r.withdrawers) },
];

export default function Behaviour({ base }) {
  const { data: d } = useDeep('behaviour', base);
  if (!d) return <Spinner />;
  const total = d.exits.filter((e) => e.bucket !== 'Before loaded data').reduce((s, e) => s + e.amount, 0);
  const quick = d.exits[0];
  return (<>
    <h3 className="sec-hdr">Money that didn’t stay</h3>
    <ChartCard title="How soon withdrawals came after the client first invested in that fund"
      sub={total ? `${pct((100 * quick.amount) / total, 0)} of withdrawals we can date (${fc(quick.amount)}, ${num(quick.clients)} clients) were from money put in within 3 months` : 'No withdrawals in the period'} height={220}>
      <BarChart horizontal labels={d.exits.map((e) => e.bucket)} format={fc} values={d.exits.map((e) => e.amount)} colors={[RED, GOLD, GOLD, INK]} />
    </ChartCard>
    <DataTable title="RM scorecard" sub="Kept of ₹100 in = how much of each ₹100 of fresh money wasn’t taken out in the same period"
      rows={d.rms} cols={rmCols} exportName="RM scorecard" initialSort={{ key: 'net', dir: 'desc' }} />
    <p className="small muted">“Before loaded data” means the client first invested in that fund in the first loaded month or earlier, so we can’t tell how long they held.</p>
  </>);
}
