// SIPs → Analysis: everything the loaded SIP reports say about bounces. Why SIPs bounce and how that moves month to
// month, how many bounces get paid later (by RM), clients who keep bouncing, and which SIP sizes, payment modes and
// fund houses bounce most.
import { useNavigate } from 'react-router-dom';
import AppShell from '../../components/layout/AppShell';
import Spinner from '../../components/ui/Spinner';
import KPICard from '../../components/ui/KPICard';
import DataTable from '../../components/ui/DataTable';
import { ChartCard, BarChart, LineChart, PALETTE, RED, GOLD, GREEN } from '../../components/ui/Charts';
import { Empty, Notice } from '../../components/ui/bits';
import { api } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { fc, fdate, num, pct } from '../../lib/formatters';
import { monthLabel } from '../../components/txns/periods';
import { useSipScope } from './useSipScope';

const r2 = (v) => pct(v, 1);
const worst = (rows) => [...rows].filter((r) => r.total >= 30).sort((a, b) => b.rate - a.rate)[0];

export default function SipAnalysis() {
  const nav = useNavigate();
  const { q, picker, manager } = useSipScope();
  const { data: d } = useApi(() => api.get('/api/sips/analysis', q), [q.userId]);
  if (!d) return <AppShell title="SIP analysis" actions={picker}><Spinner /></AppShell>;
  if (!d.span) return <AppShell title="SIP analysis" actions={picker}><Empty title="No SIP report loaded yet">Load NJ’s SIP report under NJ data upload.</Empty></AppShell>;
  const t = d.totals;
  const L = d.months.map((m) => monthLabel(m.name));
  const big = worst(d.sizes); const small = [...d.sizes].filter((r) => r.total >= 30).sort((a, b) => a.rate - b.rate)[0];
  const mode = worst(d.modes);
  const open = (r) => nav(`/clients/${r.id}`);
  return (
    <AppShell title="SIP analysis" subtitle={`All loaded SIP reports, ${fdate(d.span.from)} to ${fdate(d.span.to)}`} actions={picker}>
      {d.months.length < 3 && <Notice>Only {d.months.length} month{d.months.length === 1 ? '' : 's'} of SIP data loaded so far. Trends get sharper with every daily or monthly upload.</Notice>}
      <div className="cards">
        <KPICard label="Bounce rate" value={r2(t.rate)} sub={`${num(t.bounced)} of ${num(t.total)} instalments`} variant={t.rate > 3 ? 'red' : 'gold'} />
        <KPICard label="Paid later" value={r2(t.recoveryRate)} sub={`${num(t.recovered)} bounces recovered`} variant={t.recoveryRate >= 30 ? 'grn' : 'red'} />
        <KPICard label="Days to get paid" value={t.days === null ? '—' : num(Math.round(t.days))} sub="Average, bounce to paid instalment" />
        <KPICard label="Repeat bouncers" value={num(d.repeat.length)} sub={`2+ bounces in ${d.repeatDays} days: likely to stop`} variant="red" />
        <KPICard label="Riskiest SIP size" value={big?.name || '—'} sub={big ? `${r2(big.rate)} bounce, against ${r2(small?.rate)} for ${small?.name}` : ''} variant="amb" />
      </div>
      <div className="g2">
        <ChartCard title="Bounce rate, month by month" sub="Bounced instalments as % of all SIP instalments" height={250}>
          <LineChart labels={L} format={r2} series={[{ label: 'Bounce rate', data: d.months.map((m) => m.rate), color: RED }]} />
        </ChartCard>
        <ChartCard title="Why SIPs bounced" sub="Bounced instalments each month, by reason" height={250}>
          <BarChart stacked labels={d.reasons.months.map((m) => monthLabel(m.m))} format={num}
            datasets={d.reasons.names.map((n, i) => ({ label: n, data: d.reasons.months.map((m) => m[n] || 0), backgroundColor: PALETTE[i % PALETTE.length] }))} />
        </ChartCard>
      </div>
      <div className="g3">
        <ChartCard title="Bounce rate by SIP size" sub="Instalment amount" height={240}>
          <BarChart labels={d.sizes.map((s) => s.name)} format={r2} values={d.sizes.map((s) => s.rate || 0)} colors={RED} />
        </ChartCard>
        <ChartCard title="Bounce rate by payment mode" sub={mode ? `${mode.name} bounces most: ${r2(mode.rate)}` : ''} height={240}>
          <BarChart horizontal labels={d.modes.map((s) => s.name)} format={r2} values={d.modes.map((s) => s.rate || 0)} colors={GOLD} />
        </ChartCard>
        <ChartCard title="Bounce rate by fund house" sub="Fund houses with 20+ instalments" height={Math.max(240, d.amcs.length * 22)}>
          <BarChart horizontal labels={d.amcs.map((s) => s.name)} format={r2} values={d.amcs.map((s) => s.rate || 0)} colors={RED} />
        </ChartCard>
      </div>
      <DataTable title="Clients who keep bouncing" sub={`Bounced on 2 or more dates in the last ${d.repeatDays} days. Call them before the next date, and suggest a lower amount or a different date.`}
        rows={d.repeat} onRowClick={open} exportName="Repeat SIP bouncers" initialSort={{ key: 'bounces', dir: 'desc' }}
        cols={[
          { key: 'name', label: 'Client', sort: true, render: (r) => <><b>{r.name}</b><div className="small muted">{r.rm || 'No RM'}</div></> },
          { key: 'bounces', label: 'Bounces', align: 'r', sort: true, render: (r) => <b className="neg">{num(r.bounces)}</b> },
          { key: 'months', label: 'Months', align: 'r', sort: true },
          { key: 'amount', label: 'Bounced amount', align: 'r', sort: true, render: (r) => fc(r.amount) },
          { key: 'recovered', label: 'Paid later', align: 'r', sort: true, render: (r) => num(r.recovered) },
          { key: 'live_sip', label: 'Live SIP', align: 'r', sort: true, render: (r) => fc(r.live_sip) },
          { key: 'reasons', label: 'Reasons', render: (r) => <span className="small">{r.reasons}</span> },
          { key: 'last_date', label: 'Last bounce', sort: true, render: (r) => fdate(r.last_date) },
        ]} />
      {manager && (
        <DataTable title="Bounces and recovery by RM" sub="Paid later = bounced instalments later paid. Money still bounced = instalments never paid."
          rows={d.rms} exportName="SIP bounces by RM" initialSort={{ key: 'bounced', dir: 'desc' }}
          cols={[
            { key: 'rm', label: 'RM', sort: true, render: (r) => <b>{r.rm}</b> },
            { key: 'total', label: 'Instalments', align: 'r', sort: true, render: (r) => num(r.total) },
            { key: 'bounced', label: 'Bounced', align: 'r', sort: true, render: (r) => num(r.bounced) },
            { key: 'rate', label: 'Bounce rate', align: 'r', sort: true, render: (r) => <span className={r.rate > 3 ? 'neg' : ''}>{r2(r.rate)}</span> },
            { key: 'recoveryRate', label: 'Paid later', align: 'r', sort: true, render: (r) => <b className={r.recoveryRate >= 30 ? 'pos' : 'neg'}>{r2(r.recoveryRate)}</b> },
            { key: 'days', label: 'Days to pay', align: 'r', sort: true, render: (r) => (r.days === null ? '—' : num(Math.round(r.days))) },
            { key: 'lost_amt', label: 'Money still bounced', align: 'r', sort: true, render: (r) => <span className="neg">{fc(r.lost_amt)}</span> },
          ]} />)}
      <p className="small muted">Counts SIP instalments only, from every SIP report loaded. Paid later is seen when a later report shows the instalment paid.</p>
    </AppShell>
  );
}
