// Headline numbers for the RM, each with the change since the last review meeting.
import { fc, fdate, num, pct } from '../../lib/formatters';
import { sinceLast } from './talkingPoints';

const KPIS = [
  ['aum', 'Book (AUM)', fc], ['live_sip', 'Live SIP / month', fc], ['clients', 'Clients', num], ['sip_clients', 'SIP clients', num],
  ['score', 'Book health score', num], ['net_sip_fy', 'Net SIP this FY', fc], ['bounce_rate', 'SIP bounce rate', (v) => pct(v, 2), true],
  ['quiet', 'Clients not spoken to (90d)', num, true], ['overdue_tasks', 'Overdue tasks', num, true],
];

export default function Scorecard({ pack }) {
  const t = pack.book?.totals || {};
  const me = pack.leaderboard.rows.find((r) => r.id === pack.rm.id) || {};
  const now = { aum: t.aum, live_sip: t.live_sip, clients: t.clients, sip_clients: t.sip_clients, score: pack.score?.score,
    net_sip_fy: me.net_sip_fy, bounce_rate: me.bounce_rate, quiet: pack.quiet.count, overdue_tasks: pack.work.tasks.overdue };
  const since = sinceLast(pack);
  return (
    <>
      <div className="rv-kpis">
        {KPIS.map(([k, l, fmt, lower]) => {
          const d = since?.d[k];
          const good = d == null || d === 0 ? '' : (d > 0) !== !!lower ? 'up' : 'down';
          return (
            <div className="rv-kpi" key={k}>
              <div className="l">{l}</div>
              <div className="v">{fmt(now[k])}</div>
              {since && <div className={`d ${good}`}>{d == null ? 'no earlier figure' : d === 0 ? 'no change' : `${d > 0 ? '+' : '−'}${fmt(Math.abs(d))}`}</div>}
            </div>);
        })}
      </div>
      {since && <div className="small muted" style={{ marginTop: -8, marginBottom: 14 }}>Changes are since the last review meeting on {fdate(since.on)}.</div>}
    </>
  );
}
