// Transactions → Trends: this period against the same dates last year, how much of each month's fresh money went
// straight back out, whether the SIP book is growing (new against stopped), which days SIP money lands, and how much
// of the money rests on a few clients.
import KPICard from '../ui/KPICard';
import Spinner from '../ui/Spinner';
import { Notice } from '../ui/bits';
import { ChartCard, BarChart, LineChart, GOLD, GREEN, RED, INK } from '../ui/Charts';
import { fc, fdate, num, pct } from '../../lib/formatters';
import { monthLabel } from './periods';
import useDeep from './useDeep';

const growth = (now, then) => (then ? (100 * (now - then)) / Math.abs(then) : null);
const vs = (now, then) => { const g = growth(now, then); return g === null ? 'No data a year ago' : `${g >= 0 ? '+' : ''}${pct(g, 0)} vs last year (${fc(then)})`; };
const tone = (now, then, goodUp = true) => { const g = growth(now, then); return g === null ? '' : (g >= 0) === goodUp ? 'grn' : 'red'; };

export default function Trends({ base }) {
  const { data: t } = useDeep('trends', base);
  if (!t) return <Spinner />;
  const { now, lastYear: ly, months, sipFlow, days, concentration: c } = t;
  const L = months.map((m) => monthLabel(m.m));
  const ratio = now.fresh ? (100 * now.out) / now.fresh : 0;
  const busiest = [...days].sort((a, b) => b.amount - a.amount).slice(0, 3).map((x) => x.d);
  const sipNet = sipFlow.map((m) => m.new_n - m.stop_n);
  return (<>
    {!ly && <Notice>Loaded data doesn’t reach back a year before {fdate(t.period.from)}, so there’s no last-year comparison. Load older NJ transaction reports to see it.</Notice>}
    <div className="cards">
      <KPICard label="Fresh money" value={fc(now.fresh)} sub={ly ? vs(now.fresh, ly.fresh) : 'SIP, lumpsum and NFO'} variant={tone(now.fresh, ly?.fresh)} />
      <KPICard label="SIP money" value={fc(now.sip)} sub={ly ? vs(now.sip, ly.sip) : `${num(now.investors)} clients investing`} variant={tone(now.sip, ly?.sip)} />
      <KPICard label="Taken out" value={fc(now.out)} sub={ly ? vs(now.out, ly.out) : `${num(now.withdrawers)} clients withdrew`} variant={tone(now.out, ly?.out, false)} />
      <KPICard label="Net money in" value={fc(now.net)} sub={ly ? vs(now.net, ly.net) : 'Fresh money − taken out'} variant={now.net >= 0 ? 'grn' : 'red'} />
      <KPICard label="Of every ₹100 in, went out" value={`₹${Math.round(ratio)}`} sub="Redemptions and SWP against fresh money" variant={ratio > 70 ? 'red' : ratio > 40 ? 'gold' : 'grn'} />
    </div>
    <div className="g2">
      <ChartCard title="Money in against money out" sub="Every loaded month" height={260}>
        <BarChart labels={L} format={fc} datasets={[{ label: 'Fresh money', data: months.map((m) => m.fresh), backgroundColor: GREEN }, { label: 'Taken out', data: months.map((m) => m.out), backgroundColor: RED }]} />
      </ChartCard>
      <ChartCard title="How much of the money in went back out" sub="Taken out as % of fresh money, by month. Lower is better." height={260}>
        <LineChart labels={L} format={(v) => pct(v, 0)} series={[{ label: 'Out as % of in', data: months.map((m) => m.ratio), color: RED }]} />
      </ChartCard>
    </div>
    {sipFlow.length > 0 && (
      <div className="g2">
        <ChartCard title="Is the SIP book growing?" sub="SIPs started against stopped. Stops in the last 6 weeks show up only once 40 days pass with no instalment." height={260}>
          <BarChart labels={sipFlow.map((m) => monthLabel(m.m))} format={num} datasets={[
            { label: 'Started', data: sipFlow.map((m) => m.new_n), backgroundColor: GREEN },
            { label: 'Stopped', data: sipFlow.map((m) => -m.stop_n), backgroundColor: RED }]} stacked />
        </ChartCard>
        <ChartCard title="Net SIPs added and monthly SIP amount" sub="Started − stopped (left) and SIP-paying clients (right)" height={260}>
          <LineChart labels={sipFlow.map((m) => monthLabel(m.m))} format={num} rightFormat={num} series={[
            { label: 'Net SIPs added', data: sipNet, color: GOLD },
            { label: 'Clients paying a SIP', data: sipFlow.map((m) => months.find((x) => x.m === m.m)?.sip_clients ?? null), color: INK }]} />
        </ChartCard>
      </div>)}
    <div className="g21">
      <ChartCard title="Which day of the month SIP money lands" sub={busiest.length ? `Busiest: ${busiest.map((d) => `${d}th`).join(', ')}. Plan bounce follow-ups for the day after.` : 'In the period'} height={240}>
        <BarChart labels={days.map((x) => String(x.d))} format={fc} datasets={[{ label: 'SIP amount', data: days.map((x) => x.amount), backgroundColor: GOLD }]} />
      </ChartCard>
      <div className="panel">
        <h3>How concentrated is the money?</h3>
        <p className="small muted">Share held by the biggest clients in the period.</p>
        <div className="conc">
          <div><b>{pct(100 * c.in1, 0)}</b><span>of fresh money came from the top 1% of {num(c.investors)} investors</span></div>
          <div><b>{pct(100 * c.in10, 0)}</b><span>from the top 10%</span></div>
          <div><b className="neg">{pct(100 * c.out1, 0)}</b><span>of withdrawals came from the top 1% of {num(c.withdrawers)} withdrawers</span></div>
          <div><b className="neg">{pct(100 * c.out10, 0)}</b><span>from the top 10%</span></div>
        </div>
      </div>
    </div>
    <p className="small muted">Last year means the same dates a year earlier. A SIP stops when no instalment comes for 40 days; the latest weeks can’t show stops yet.</p>
  </>);
}
