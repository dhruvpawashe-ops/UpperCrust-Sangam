// Month by month over the last year, from the dates inside the NJ report.
import { CalendarPlus, Repeat } from 'lucide-react';
import { ChartCard, BarChart, GOLD, INK } from '../ui/Charts';
import { fc, num } from '../../lib/formatters';

const mon = (ym) => new Date(`${ym}-01T00:00:00Z`).toLocaleString('en-IN', { month: 'short', year: '2-digit', timeZone: 'UTC' });

export default function Momentum({ b }) {
  const m = b.monthly; const labels = m.months.map(mon);
  const t = b.totals;
  return (
    <div className="g2" style={{ marginBottom: 18 }}>
      <ChartCard title="SIPs started each month" sub={`${num(t.sips_started_fy)} this FY · ${num(t.sips_started_90)} in the last 90 days`} icon={Repeat} tone="grn" height={240}>
        <BarChart labels={labels} format={num} datasets={[{ label: 'Clients whose latest SIP started', data: m.sipsStarted, backgroundColor: INK }]} />
      </ChartCard>
      <ChartCard title="New clients each month" sub={`${num(t.new_clients_fy)} this FY · ${num(t.new_clients_90)} in the last 90 days`} icon={CalendarPlus} height={240}>
        <BarChart labels={labels} format={num} datasets={[{ label: 'New clients', data: m.newClients, backgroundColor: GOLD }]} />
      </ChartCard>
      <div className="small muted" style={{ gridColumn: '1 / -1', marginTop: -8 }}>
        SIP starts use each client's “Latest SIP Started On” date; new clients are worked back from “MF Investment Age in NJ”. SIP amount started in these months: {fc(m.sipsStartedAmount.reduce((a, x) => a + x, 0))} live today.
      </div>
    </div>
  );
}
