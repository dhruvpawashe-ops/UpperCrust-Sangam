// Transactions → SIP book: how many SIPs started, kept running, stepped up and stopped in the period.
// A SIP is one client + folio + fund. "New" means its first instalment in loaded NJ data is in the period.
import KPICard from '../ui/KPICard';
import { ChartCard, BarChart, GOLD } from '../ui/Charts';
import { Notice } from '../ui/bits';
import { fc, num } from '../../lib/formatters';
import { monthLabel } from './periods';
import SipSurvival from './SipSurvival';

export default function SipBook({ d, base }) {
  const s = d.sips;
  const net = s.new_amt + s.stepped_amt - s.stopped_amt;
  return (<>
    {!s.reliable && <Notice>Loaded data starts only {num(Math.max(0, s.historyDays))} days before this period, so some SIPs counted as new may be older ones. Pick a later period, or load older NJ transaction reports.</Notice>}
    <div className="cards">
      <KPICard label="New SIPs" value={num(s.new_n)} sub={`${fc(s.new_amt)} a month · ${num(s.new_clients)} clients`} variant="grn" />
      <KPICard label="Kept running" value={num(s.running_n)} sub="Started before, paid in this period" variant="gold" />
      <KPICard label="Stepped up" value={num(s.stepped_n)} sub={`+${fc(s.stepped_amt)} a month`} variant="grn" />
      <KPICard label="Stopped" value={num(s.stopped_n)} sub={`${fc(s.stopped_amt)} a month · no instalment for 40+ days`} variant="red" />
      <KPICard label="Net change in monthly SIP" value={`${net >= 0 ? '+' : ''}${fc(net)}`} sub="New + step-ups − stopped" variant={net >= 0 ? 'grn' : 'red'} />
    </div>
    {s.months.length > 0 && (
      <ChartCard title="New SIPs, month by month" sub="Number of SIPs whose first instalment was that month" height={240}>
        <BarChart labels={s.months.map((x) => monthLabel(x.m))} format={num} datasets={[{ label: 'New SIPs', data: s.months.map((x) => x.n), backgroundColor: GOLD }]} />
      </ChartCard>)}
    <p className="small muted">A SIP is one client, folio and fund. Stopped means its last instalment was in this period and nothing came for 40 days after, up to the latest loaded date. A SIP that simply finished its tenure counts as stopped too.</p>
    <SipSurvival base={base} />
  </>);
}
