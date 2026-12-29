// Transactions → Funds & AMCs: which fund categories and fund houses money went into and left, net, and STP moves.
import { ChartCard, BarChart, DonutChart, GREEN, RED, GOLD, PALETTE } from '../ui/Charts';
import DataTable from '../ui/DataTable';
import KPICard from '../ui/KPICard';
import Spinner from '../ui/Spinner';
import { fc, num, pct } from '../../lib/formatters';
import useDeep from './useDeep';

const cols = (what) => [
  { key: 'name', label: what, sort: true, render: (r) => <b>{r.name}</b> },
  { key: 'fresh', label: 'Fresh money', align: 'r', sort: true, render: (r) => fc(r.fresh) },
  { key: 'sip', label: 'of which SIP', align: 'r', sort: true, render: (r) => <span className="muted">{fc(r.sip)}</span> },
  { key: 'out', label: 'Taken out', align: 'r', sort: true, render: (r) => <span className="neg">{fc(r.out)}</span> },
  { key: 'net', label: 'Net', align: 'r', sort: true, render: (r) => <b className={r.net >= 0 ? 'pos' : 'neg'}>{fc(r.net)}</b> },
  { key: 'moved', label: 'STP & switch in − out', align: 'r', sort: true, render: (r) => (r.moved ? fc(r.moved) : '—') },
  { key: 'clients', label: 'Investing clients', align: 'r', sort: true, render: (r) => num(r.clients) },
];

export default function FundsFlow({ base }) {
  const { data: d } = useDeep('funds', base);
  if (!d) return <Spinner />;
  const cats = d.categories.filter((c) => c.fresh || c.out);
  const amcs = d.amcs.filter((c) => c.fresh || c.out);
  const total = amcs.reduce((s, a) => s + a.fresh, 0);
  const top = amcs.slice(0, 8);
  const rest = total - top.reduce((s, a) => s + a.fresh, 0);
  const top3 = total ? (100 * amcs.slice(0, 3).reduce((s, a) => s + a.fresh, 0)) / total : 0;
  const byNet = [...cats].sort((a, b) => b.net - a.net);
  const leaking = [...cats].filter((c) => c.fresh >= 0.02 * total).sort((a, b) => b.out / b.fresh - a.out / a.fresh)[0];
  return (<>
    <div className="cards c4">
      <KPICard label="Biggest net inflow" value={byNet[0]?.name || '—'} sub={byNet[0] ? `${fc(byNet[0].net)} net` : ''} variant="grn" />
      <KPICard label="Weakest category" value={byNet.at(-1)?.name || '—'} sub={byNet.at(-1) ? `${fc(byNet.at(-1).net)} net` : ''} variant="red" />
      <KPICard label="Most taken back out" value={leaking?.name || '—'} sub={leaking ? `${pct((100 * leaking.out) / leaking.fresh, 0)} of what came in` : ''} variant="gold" />
      <KPICard label="Top 3 fund houses" value={pct(top3, 0)} sub={`of fresh money · ${num(amcs.length)} fund houses used`} />
    </div>
    <ChartCard title="Fresh money in and taken out, by fund category" sub="Where clients are putting money, and where they're pulling it" height={Math.max(260, cats.length * 30)}>
      <BarChart horizontal labels={cats.map((c) => c.name)} format={fc} datasets={[
        { label: 'Fresh money', data: cats.map((c) => c.fresh), backgroundColor: GREEN },
        { label: 'Taken out', data: cats.map((c) => c.out), backgroundColor: RED }]} />
    </ChartCard>
    <div className="g21">
      <ChartCard title="Net money by category" sub="Fresh money − taken out" height={Math.max(240, cats.length * 26)}>
        <BarChart horizontal labels={byNet.map((c) => c.name)} format={fc} values={byNet.map((c) => c.net)} colors={byNet.map((c) => (c.net >= 0 ? GOLD : RED))} />
      </ChartCard>
      <ChartCard title="Fund house share of fresh money" sub="Top 8 and the rest" height={260}>
        <DonutChart labels={[...top.map((a) => a.name), ...(rest > 0 ? ['Others'] : [])]} values={[...top.map((a) => a.fresh), ...(rest > 0 ? [rest] : [])]}
          format={fc} colors={PALETTE} center={{ value: num(amcs.length), label: 'fund houses' }} />
      </ChartCard>
    </div>
    <DataTable title="Fund categories" rows={cats} cols={cols('Category')} exportName="Fund categories" initialSort={{ key: 'fresh', dir: 'desc' }} />
    <DataTable title="Fund houses" rows={amcs} cols={cols('Fund house')} exportName="Fund houses" initialSort={{ key: 'fresh', dir: 'desc' }} />
    <p className="small muted">Category and fund house are read from the fund name, so a fund with an unusual name may sit in “Other equity”.</p>
  </>);
}
