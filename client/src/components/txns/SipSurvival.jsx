// Transactions → SIP book, lower half: of the SIPs started each month, how many were still paying 3, 6 and 12 months
// later, and how long the SIPs that stopped had lasted. Covers all loaded data, not just the chosen period.
import Spinner from '../ui/Spinner';
import { ChartCard, BarChart, RED } from '../ui/Charts';
import { num, pct } from '../../lib/formatters';
import { monthLabel } from './periods';
import useDeep from './useDeep';

const cell = (n, of, ready) => {
  if (!ready) return <td className="heat na">—</td>;
  const p = of ? (100 * n) / of : 0;
  return <td className="heat" style={{ background: `hsl(${Math.round(p * 1.2)}, 55%, ${92 - p * 0.25}%)` }} title={`${num(n)} of ${num(of)}`}>{pct(p, 0)}</td>;
};

export default function SipSurvival({ base }) {
  const { data: d } = useDeep('cohorts', { userId: base.userId });
  if (!d) return <Spinner />;
  if (!d.cohorts.length) return null;
  const all = d.cohorts.reduce((a, c) => ({ n: a.n + c.n, now: a.now + c.now }), { n: 0, now: 0 });
  const early = d.lifetimes.filter((l) => l.o <= 3).reduce((s, l) => s + l.n, 0);
  const stopped = d.lifetimes.reduce((s, l) => s + l.n, 0);
  return (<>
    <h3 className="sec-hdr">How long new SIPs last</h3>
    <div className="g21">
      <div className="panel">
        <p className="small muted">SIPs grouped by the month they started. Each cell is the share still paying that many months later; — means not enough time has passed.
          {' '}Overall {pct(all.n ? (100 * all.now) / all.n : 0, 0)} of {num(all.n)} SIPs started are still running.</p>
        <table className="heatmap">
          <thead><tr><th>Started</th><th>SIPs</th><th>After 3 months</th><th>After 6 months</th><th>After 12 months</th><th>Still running</th></tr></thead>
          <tbody>{d.cohorts.map((c) => (
            <tr key={c.m}><td><b>{monthLabel(c.m)}</b></td><td>{num(c.n)}</td>
              {cell(c.m3, c.n, c.age >= 3)}{cell(c.m6, c.n, c.age >= 6)}{cell(c.m12, c.n, c.age >= 12)}{cell(c.now, c.n, true)}</tr>))}</tbody>
        </table>
      </div>
      <ChartCard title="How long stopped SIPs lasted" sub={stopped ? `${pct((100 * early) / stopped, 0)} stopped within 3 months: the first instalments are where SIPs are lost` : 'No stopped SIPs yet'} height={240}>
        <BarChart labels={d.lifetimes.map((l) => l.bucket)} format={num} values={d.lifetimes.map((l) => l.n)} colors={RED} />
      </ChartCard>
    </div>
  </>);
}
