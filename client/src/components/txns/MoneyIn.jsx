// Transactions → Money in: where fresh money came from (SIP, lumpsum, NFO; STP and switches only move money between
// funds), month by month against what went out, and the size of a typical ticket.
import KPICard from '../ui/KPICard';
import { ChartCard, BarChart, DonutChart, GREEN, RED, PALETTE } from '../ui/Charts';
import DataTable from '../ui/DataTable';
import { fc, num, pct } from '../../lib/formatters';
import { monthLabel } from './periods';

const LABEL = { sip: 'SIP instalments', lumpsum: 'Lumpsum purchases', nfo: 'NFO', stp_in: 'STP in (from another fund)',
  switch_in: 'Switch in (from another fund)', transfer_in: 'Transfer in', div_reinvest: 'Dividend reinvested' };
const FRESH = ['sip', 'lumpsum', 'nfo'];

export default function MoneyIn({ d, totals }) {
  const src = d.money.sources;
  const fresh = src.filter((x) => FRESH.includes(x.kind));
  const freshTotal = fresh.reduce((a, x) => a + x.amount, 0);
  const by = Object.fromEntries(src.map((x) => [x.kind, x]));
  const z = d.funds.sizes;
  const m = d.money.months;
  return (<>
    <div className="cards c4">
      <KPICard label="Fresh money in" value={fc(freshTotal)} sub={`${num(d.money.freshClients)} clients · ${num(by.sip?.clients || 0)} through SIP, ${num(by.lumpsum?.clients || 0)} lumpsum`} variant="grn" />
      <KPICard label="Through SIPs" value={fc(by.sip?.amount || 0)} sub={`${pct(freshTotal ? (100 * (by.sip?.amount || 0)) / freshTotal : 0, 0)} of fresh money · ${num(by.sip?.n || 0)} instalments`} variant="gold" />
      <KPICard label="Lumpsum and NFO" value={fc((by.lumpsum?.amount || 0) + (by.nfo?.amount || 0))} sub={`${num((by.lumpsum?.n || 0) + (by.nfo?.n || 0))} purchases`} />
      <KPICard label="Net after withdrawals" value={fc(totals.net)} sub={totals.net >= 0 ? 'More came in than went out' : 'More went out than came in'} variant={totals.net >= 0 ? 'grn' : 'red'} />
    </div>
    <div className="g2">
      <ChartCard title="Where fresh money came from" sub="SIP, lumpsum and NFO" height={240}>
        <DonutChart labels={fresh.map((x) => LABEL[x.kind])} values={fresh.map((x) => x.amount)} format={fc} center={fc(freshTotal)} />
      </ChartCard>
      <ChartCard title="Money in and out, month by month" sub="Fresh money against redemptions and SWP" height={240}>
        <BarChart labels={m.map((x) => monthLabel(x.m))} format={fc}
          datasets={[{ label: 'SIP', data: m.map((x) => x.sip), backgroundColor: PALETTE[0], stack: 'in' },
            { label: 'Lumpsum and NFO', data: m.map((x) => x.lumpsum), backgroundColor: GREEN, stack: 'in' },
            { label: 'Taken out', data: m.map((x) => x.out), backgroundColor: RED, stack: 'out' }]} stacked />
      </ChartCard>
    </div>
    <DataTable title="Every source of money in" sub="STP, switches and transfers move money already with us from one fund to another: they are not fresh money" flush rows={src}
      cols={[
        { key: 'kind', label: 'Source', render: (x) => <b>{LABEL[x.kind] || x.kind}</b> },
        { key: 'amount', label: 'Amount', align: 'r', render: (x) => fc(x.amount) },
        { key: 'n', label: 'Transactions', align: 'r', render: (x) => num(x.n) },
        { key: 'clients', label: 'Clients', align: 'r', render: (x) => num(x.clients) },
        { key: 'avg', label: 'Average', align: 'r', render: (x) => fc(x.amount / x.n) },
        { key: 'type', label: '', render: (x) => (FRESH.includes(x.kind) ? <span className="bdg bdg-grn">Fresh</span> : <span className="bdg bdg-gray">Not fresh money</span>) },
      ]} />
    <div className="cards c3" style={{ marginTop: 18 }}>
      <KPICard label="Typical SIP instalment" value={fc(z.sip?.median || 0)} sub={`Average ${fc(z.sip?.avg || 0)}`} />
      <KPICard label="Typical lumpsum" value={fc(z.lumpsum?.median || 0)} sub={`Average ${fc(z.lumpsum?.avg || 0)} · ${num(z.lumpsum?.big || 0)} of ₹5 L or more`} />
      <KPICard label="Typical redemption" value={fc(z.redemption?.median || 0)} sub={`Average ${fc(z.redemption?.avg || 0)} · ${num(z.redemption?.big || 0)} of ₹5 L or more`} variant="red" />
    </div>
  </>);
}
