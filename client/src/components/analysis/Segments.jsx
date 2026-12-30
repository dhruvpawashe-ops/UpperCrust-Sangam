// Book health → Segments: how the book splits by client size, who moved up or down a size band since the report
// before, how recently each slice of the book was contacted, and the mix by equity share, returns and age.
import Spinner from '../ui/Spinner';
import KPICard from '../ui/KPICard';
import HeatGrid from '../ui/HeatGrid';
import { ChartCard, BarChart, DonutChart, PALETTE, GOLD, INK, RED, GREEN } from '../ui/Charts';
import { Notice } from '../ui/bits';
import { api } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { fc, fdate, num, pct } from '../../lib/formatters';

const share = (rows, k) => { const t = rows.reduce((s, r) => s + r[k], 0); return (r) => (t ? (100 * r[k]) / t : 0); };

function Split({ title, sub, rows, colors }) {
  return (
    <ChartCard title={title} sub={sub} height={240}>
      <BarChart labels={rows.map((r) => r.name)} format={(v) => pct(v, 0)} datasets={[
        { label: '% of clients', data: rows.map(share(rows, 'n')), backgroundColor: colors?.[0] || INK },
        { label: '% of AUM', data: rows.map(share(rows, 'aum')), backgroundColor: colors?.[1] || GOLD }]} />
    </ChartCard>
  );
}

export default function Segments() {
  const { data: d } = useApi(() => api.get('/api/insights/segments'), []);
  if (!d) return <Spinner />;
  const b = d.bands; const aum = b.reduce((s, r) => s + r.aum, 0); const n = b.reduce((s, r) => s + r.n, 0);
  const top2 = b.slice(-2).reduce((a, r) => ({ n: a.n + r.n, aum: a.aum + r.aum }), { n: 0, aum: 0 });
  const small = b[0];
  const c = d.contact; const never = c.find((x) => x.name === 'Never logged'); const recent = c[0];
  const m = d.moves;
  return (<>
    <div className="cards">
      <KPICard label="₹1 Cr+ clients" value={num(top2.n)} sub={`${pct(n ? (100 * top2.n) / n : 0, 1)} of clients hold ${pct(aum ? (100 * top2.aum) / aum : 0, 0)} of AUM`} variant="gold" />
      <KPICard label="Under ₹1 L clients" value={num(small.n)} sub={`${pct(n ? (100 * small.n) / n : 0, 0)} of clients, ${pct(aum ? (100 * small.aum) / aum : 0, 1)} of AUM`} />
      <KPICard label="Moved up a band" value={m ? num(m.up) : '—'} sub={m ? `since ${fdate(m.from)}` : 'Needs two NJ reports'} variant="grn" />
      <KPICard label="Moved down a band" value={m ? num(m.down) : '—'} sub={m ? `since ${fdate(m.from)}` : 'Needs two NJ reports'} variant="red" />
      <KPICard label="AUM contacted in 30 days" value={pct(aum ? (100 * recent.aum) / aum : 0, 0)} sub={`${fc(never.aum)} with no contact ever logged`} variant={recent.aum < aum / 2 ? 'red' : 'grn'} />
    </div>
    <div className="g21">
      <ChartCard title="Clients and AUM by client size" sub="How few clients carry the book" height={260}>
        <BarChart labels={b.map((r) => r.name)} format={(v) => pct(v, 0)} datasets={[
          { label: '% of clients', data: b.map(share(b, 'n')), backgroundColor: INK },
          { label: '% of AUM', data: b.map(share(b, 'aum')), backgroundColor: GOLD },
          { label: '% of live SIP', data: b.map(share(b, 'sip')), backgroundColor: GREEN }]} />
      </ChartCard>
      <ChartCard title="When the book was last contacted" sub="Share of AUM, from calls and meetings logged in Sangam" height={260}>
        <DonutChart labels={c.map((x) => x.name)} values={c.map((x) => x.aum)} format={fc} colors={[GREEN, GOLD, '#e0a23b', RED, '#9aa7b4']}
          center={{ value: fc(aum), label: 'AUM' }} />
      </ChartCard>
    </div>
    {m && (
      <ChartCard title={`Clients moving between size bands, ${fdate(m.from)} to ${fdate(m.to)}`} sub="Rows: band in the earlier report. Columns: band now. Off-diagonal cells are clients who moved." height="auto">
        <HeatGrid rows={m.bands.map((x) => [x, x])} cols={m.bands.map((x) => [x, x])} format={num}
          value={(was, now) => m.cells.find((x) => x.was === was && x.now === now)?.n} />
      </ChartCard>)}
    <div className="g3">
      <Split title="Equity share of each client’s portfolio" sub="% of clients and of AUM" rows={d.equity} />
      <Split title="Client returns (XIRR)" sub="From the NJ report" rows={d.xirr} colors={[INK, GREEN]} />
      <Split title="Client age" sub="% of clients and of AUM" rows={d.age} colors={[INK, PALETTE[3]]} />
    </div>
    {never.n > n / 2 && <Notice>Most clients have no call or meeting logged in Sangam yet, so “last contacted” mostly shows logging, not real contact. It sharpens as RMs log their calls.</Notice>}
  </>);
}
