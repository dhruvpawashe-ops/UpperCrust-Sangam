// SIP book at a glance: live SIPs, growth this FY, last month's debits, why SIPs bounce, which banks and dates.
import { useNavigate } from 'react-router-dom';
import AppShell from '../../components/layout/AppShell';
import KPICard from '../../components/ui/KPICard';
import Spinner from '../../components/ui/Spinner';
import { ChartCard, BarChart, DonutChart, GREEN, RED, PALETTE } from '../../components/ui/Charts';
import { Notice } from '../../components/ui/bits';
import { api } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { fc, fdate, num, pct } from '../../lib/formatters';
import { useSipScope } from './useSipScope.jsx';

export default function SipOverview() {
  const nav = useNavigate();
  const { q, picker } = useSipScope();
  const { data } = useApi(() => api.get('/api/sips/overview', q), [q.userId]);
  if (!data) return <AppShell title="SIPs"><Spinner /></AppShell>;
  const b = data.book; const d = data.debits || {};
  const net = Number(b.gross_fy || 0) - Number(b.closed_fy || 0);
  const okRate = d.total ? 100 - (100 * d.bounced) / d.total : null;
  const tab = (t) => nav(`/sips?tab=${t}${q.userId ? `&userId=${q.userId}` : ''}`);
  return (
    <AppShell title="SIPs" actions={picker}>
      {!b.has_list && <Notice>Upload the NJ Investor List to see SIP counts, SIP AUM, new vs closed SIPs and 2-year change.</Notice>}
      {!data.period && <Notice>No SIP transaction report loaded yet. Upload it on NJ data upload to see bounces and debits.</Notice>}
      <div className="cards">
        <KPICard label="Live SIP" value={fc(b.live_sip)} sub={`${num(b.sip_count)} SIPs · ${num(b.sip_clients)} clients`} variant="grn" onClick={() => nav('/clients?segment=sip')} />
        <KPICard label="Net SIP growth this FY" value={fc(net)} sub={`${fc(b.gross_fy)} started − ${fc(b.closed_fy)} closed`} variant={net >= 0 ? 'gold' : 'red'} />
        <KPICard label="SIP share of MF AUM" value={pct(b.mf_aum > 0 ? (100 * b.sip_aum) / b.mf_aum : null, 0)} sub={`${fc(b.sip_aum)} built through SIPs`} />
        <KPICard label="Live SIP change in 2 years" value={fc(b.change_2y)} sub="as per NJ" variant={b.change_2y >= 0 ? '' : 'red'} />
        <KPICard label="Invested, no SIP" value={num(b.no_sip_clients)} sub="easy SIP conversations" variant="amb" onClick={() => nav('/clients?segment=no_sip')} />
      </div>
      {data.period && (<>
        <div className="eyebrow">Debits {fdate(data.period.from)} – {fdate(data.period.to)}</div>
        <div className="cards">
          <KPICard label="Debits that went through" value={pct(okRate, 1)} sub={`${num(d.total - d.bounced)} of ${num(d.total)} · ${fc(d.amount)}`} variant="grn" />
          <KPICard label="Bounced" value={num(d.bounced)} sub={`${fc(d.bounced_amount)} missed${d.paid_later ? ` · ${num(d.paid_later)} more paid later` : ''}`} variant="red" onClick={() => tab('bounces')} />
          <KPICard label="Clients to call" value={num(d.open_clients ?? d.bounced_clients)} sub={`of ${num(d.bounced_clients)} who bounced · open the list`} variant="amb" onClick={() => tab('bounces')} />
          <KPICard label="Closed SIPs this FY" value={num(b.closed_clients_fy)} sub={`${fc(b.closed_fy)} a month lost`} onClick={() => tab('closed')} />
        </div>
        <div className="g2">
          <ChartCard title="Why SIPs bounced" sub="Instalments by reason" height={240}>
            {data.reasons.length ? <DonutChart labels={data.reasons.map((r) => r.name)} values={data.reasons.map((r) => r.n)} format={num} colors={PALETTE} onPick={() => tab('bounces')} />
              : <div className="small muted">No bounces in this period.</div>}
          </ChartCard>
          <ChartCard title="Bounce rate by bank" sub="Banks with 10+ debits" height={240}>
            <BarChart horizontal labels={data.banks.filter((x) => x.total >= 10).slice(0, 8).map((x) => x.name)}
              values={data.banks.filter((x) => x.total >= 10).slice(0, 8).map((x) => Number(((100 * x.bounced) / x.total).toFixed(2)))} format={(v) => `${v}%`} colors={[RED]} />
          </ChartCard>
        </div>
        <ChartCard title="Debits by date of the month" sub="Green went through, red bounced · spread dates to avoid month-end crunch" height={220}>
          <BarChart stacked labels={data.days.map((x) => String(x.d))}
            datasets={[{ label: 'Went through', data: data.days.map((x) => x.total - x.bounced), backgroundColor: GREEN }, { label: 'Bounced', data: data.days.map((x) => x.bounced), backgroundColor: RED }]} format={num} />
        </ChartCard>
      </>)}
    </AppShell>
  );
}
