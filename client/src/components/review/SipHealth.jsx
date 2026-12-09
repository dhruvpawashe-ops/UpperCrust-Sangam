// The RM's SIP book: size, how it moved this FY, last month's bounces and who stopped.
import { useNavigate } from 'react-router-dom';
import { Tier } from '../ui/bits';
import { fc, fdate, num, pct } from '../../lib/formatters';

export default function SipHealth({ pack }) {
  const nav = useNavigate();
  const o = pack.sips.overview; const b = o.book || {}; const d = o.debits || {};
  const stats = [
    ['Live SIP / month', fc(b.live_sip)], ['SIP clients', num(b.sip_clients)], ['Started this FY', fc(b.gross_fy)], ['Closed this FY', fc(b.closed_fy)],
    ['Net this FY', fc((Number(b.gross_fy) || 0) - (Number(b.closed_fy) || 0))], ['Clients who stopped (FY)', num(b.closed_clients_fy)],
    [`Bounced ${o.period ? `${fdate(o.period.from)} – ${fdate(o.period.to)}` : 'last report'}`, `${num(d.bounced)} of ${num(d.total)} (${pct(d.total ? (d.bounced / d.total) * 100 : null, 1)})`],
    ['Clients with money but no SIP', num(b.no_sip_clients)],
  ];
  return (
    <>
      <div className="rv-kpis">{stats.map(([l, v]) => <div className="rv-kpi" key={l}><div className="l">{l}</div><div className="v" style={{ fontSize: 16 }}>{v}</div></div>)}</div>
      <div className="g2">
        <div className="panel">
          <div className="panel-t">Bounced SIPs · {num(pack.sips.bounceCount)} clients</div>
          <div className="panel-sub">Biggest first · <button className="link" onClick={() => nav(`/sips?tab=bounces&userId=${pack.rm.id}`)}>open all</button></div>
          {pack.sips.bounces.length ? <ul className="rv-list">{pack.sips.bounces.map((r) => (
            <li key={r.id}><div><button className="link" onClick={() => nav(`/clients/${r.id}`)}>{r.name}</button> <Tier t={r.tier} />
              <div className="small muted">{r.reason_group} · {r.months > 1 ? `${r.months} months running` : 'first bounce'}{!r.action || r.action.status === 'open' ? ' · not followed up yet' : ` · ${r.action.status.replace(/_/g, ' ')}`}</div></div>
              <div className="r">{fc(r.amount)}</div></li>))}</ul> : <div className="small muted">No bounces in the last report.</div>}
        </div>
        <div className="panel">
          <div className="panel-t">SIPs stopped this FY · {num(pack.sips.closedCount)} clients</div>
          <div className="panel-sub">Biggest first · <button className="link" onClick={() => nav(`/sips?tab=closed&userId=${pack.rm.id}`)}>open all</button></div>
          {pack.sips.closed.length ? <ul className="rv-list">{pack.sips.closed.map((r) => (
            <li key={r.id}><div><button className="link" onClick={() => nav(`/clients/${r.id}`)}>{r.name}</button> <Tier t={r.tier} />
              <div className="small muted">{r.lost ? 'No SIP left' : `still ${fc(r.live_sip)}/month live`}</div></div>
              <div className="r neg">−{fc(r.sip_closed_fy)}</div></li>))}</ul> : <div className="small muted">No SIPs stopped this FY.</div>}
        </div>
      </div>
    </>
  );
}
