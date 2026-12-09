// What the RM did in the chosen period next to the team average, plus their book health score parts.
import { BarChart, ChartCard, GOLD, INK } from '../ui/Charts';
import { fc, fdate, num } from '../../lib/formatters';

const SHOW = ['net_sales', 'lumpsum', 'sip_gross', 'sips_started', 'aum_growth', 'new_accounts', 'interactions', 'meetings', 'reviews', 'clients_met', 'conversions', 'leads_won', 'tickets_raised'];

export default function ActivityVsTeam({ pack }) {
  const a = pack.activity;
  const keys = SHOW.filter((k) => k in (a.values || {}));
  const money = keys.filter((k) => a.money[k]);
  const counts = keys.filter((k) => !a.money[k]);
  const fmt = (k, v) => (v == null ? '—' : a.money[k] ? fc(v) : num(v));
  const b = a.basis;
  return (
    <>
      {b?.startDate && <div className="small muted" style={{ marginBottom: 8 }}>
        Sales figures compare the NJ reports of {fdate(b.startDate)} and {fdate(b.endDate)} — the closest uploads to this period.</div>}
      <div className="g2">
        <ChartCard title="Money moved vs team average" height={300}>
          <BarChart horizontal labels={money.map((k) => a.labels[k])} format={fc}
            datasets={[{ label: pack.rm.full_name, data: money.map((k) => Number(a.values[k]) || 0), backgroundColor: GOLD },
              { label: 'Team average', data: money.map((k) => Number(a.teamAvg[k]) || 0), backgroundColor: INK }]} />
        </ChartCard>
        <ChartCard title="Work done vs team average" height={300}>
          <BarChart horizontal labels={counts.map((k) => a.labels[k])} format={num}
            datasets={[{ label: pack.rm.full_name, data: counts.map((k) => Number(a.values[k]) || 0), backgroundColor: GOLD },
              { label: 'Team average', data: counts.map((k) => Number(a.teamAvg[k]) || 0), backgroundColor: INK }]} />
        </ChartCard>
      </div>
      <div className="panel" style={{ marginTop: 16 }}>
        <ul className="rv-list">
          {keys.map((k) => {
            const v = Number(a.values[k]); const t = Number(a.teamAvg[k]);
            const tone = a.values[k] == null || a.teamAvg[k] == null || v === t ? '' : v > t ? 'pos' : 'neg';
            return <li key={k}><span>{a.labels[k]}</span><span className="r"><b className={tone}>{fmt(k, a.values[k])}</b> <span className="small muted">team avg {fmt(k, a.teamAvg[k])}</span></span></li>;
          })}
        </ul>
      </div>
    </>
  );
}

export function HealthParts({ score }) {
  if (!score) return null;
  return (
    <div className="panel">
      <div className="panel-t">Book health score · {num(score.score)}/100</div>
      <div className="panel-sub">Six parts, 20 points each (scaled to 100)</div>
      <ul className="rv-list">
        {score.parts.map((p) => (
          <li key={p.key}>
            <div style={{ flex: 1 }}><div>{p.label}</div><div className="small muted">{p.about} · {p.rule}</div>
              <div className="rv-bar"><i style={{ width: `${(p.points / 20) * 100}%`, background: p.points >= 15 ? 'var(--green)' : p.points < 8 ? 'var(--red)' : undefined }} /></div></div>
            <div className="r"><b>{p.points}</b>/20</div>
          </li>))}
      </ul>
    </div>
  );
}
