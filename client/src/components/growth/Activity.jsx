// What the RM did in Sangam over a chosen period, plus counts the NJ report can date (SIP starts, new clients).
// Every period shows the same measures, so nothing appears or disappears when the period changes.
import { Activity as Icon, ArrowLeftRight } from 'lucide-react';
import KPICard from '../ui/KPICard';
import Spinner from '../ui/Spinner';
import { ChartCard, BarChart, GOLD, MUTED } from '../ui/Charts';
import { Seg } from '../ui/bits';
import { api } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { fc, fdate, num } from '../../lib/formatters';
import { HORIZONS } from '../../lib/labels';

const ALWAYS = ['sips_started', 'new_accounts', 'reviews', 'clients_met', 'interactions', 'meetings', 'conversions', 'leads_won', 'tickets_raised'];
const BETWEEN = ['sip_gross', 'sip_net', 'aum_growth', 'net_sales', 'lumpsum'];

export default function Activity({ userId, horizon, onHorizon }) {
  const { data } = useApi(() => api.get('/api/performance', { horizon, userId }), [horizon, userId]);
  const two = data?.basis && !data.basis.single;
  const pick = (keys) => keys.map((k) => data.metrics.find((m) => m.metric === k)).filter((m) => m && m.value !== null);
  return (<>
    <div className="eyebrow"><Icon />Effort and results by period</div>
    <div className="toolbar"><Seg options={HORIZONS} value={horizon} onChange={onHorizon} />
      {data && <span className="small muted">{fdate(data.period.from)} – {fdate(data.period.to)} · compared with the previous period</span>}</div>
    {!data ? <Spinner /> : (<>
      <div className="cards">
        {pick(ALWAYS).map((m) => {
          const d = m.previous === null ? null : m.value - m.previous;
          return <KPICard key={m.metric} label={m.label} value={num(m.value)} variant={!d ? '' : d > 0 ? 'grn' : 'red'}
            sub={<>{d === null ? 'previous —' : d === 0 ? 'same as before' : `${d > 0 ? '▲' : '▼'} ${num(Math.abs(d))} vs previous`}{m.rank ? ` · #${m.rank} of ${m.of}` : ''}</>} />;
        })}
      </div>
      <ChartCard title="You vs team average" sub="Same period" height={230}>
        <BarChart labels={pick(ALWAYS).map((m) => m.label.replace(/ \(.*\)/, ''))} format={num}
          datasets={[{ label: data.user.full_name.split(' ')[0], data: pick(ALWAYS).map((m) => m.value), backgroundColor: GOLD },
            { label: 'Team average', data: pick(ALWAYS).map((m) => Math.round((m.teamAvg || 0) * 10) / 10), backgroundColor: MUTED }]} />
      </ChartCard>
      {two && (
        <div className="panel">
          <div className="card-hd"><span className="chip-ico river"><ArrowLeftRight /></span>
            <div><div className="t">Change between NJ reports</div><div className="s">{fdate(data.basis.startDate)} → {fdate(data.basis.endDate)}</div></div></div>
          <div className="cards" style={{ marginBottom: 0 }}>{pick(BETWEEN).map((m) => (
            <KPICard key={m.metric} label={m.label} value={fc(m.value)} variant={m.value > 0 ? 'grn' : m.value < 0 ? 'red' : ''} sub={m.rank ? `#${m.rank} of ${m.of}` : ''} />))}</div>
        </div>
      )}
    </>)}
  </>);
}
