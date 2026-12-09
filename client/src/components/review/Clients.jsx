// Clients to talk about: the biggest ones gone quiet, the call lists waiting, and the top of the book.
import { useNavigate } from 'react-router-dom';
import { Tier } from '../ui/bits';
import { ago, fc, num } from '../../lib/formatters';

const LISTS = [['pms', 'PMS prospects'], ['stepup', 'SIP anniversaries (step-up)'], ['family', 'Family members without an account'],
  ['mix', 'Asset-mix conversations'], ['loss', 'Clients sitting on a loss'], ['birthday', 'Birthdays this week'], ['minor', 'Minors turning 18']];

export default function Clients({ pack }) {
  const nav = useNavigate();
  const id = pack.rm.id;
  return (
    <div className="g2">
      <div className="panel">
        <div className="panel-t">Not spoken to in 90 days · {num(pack.quiet.count)} clients, {fc(pack.quiet.aum)}</div>
        <div className="panel-sub">Biggest first · <button className="link" onClick={() => nav(`/clients?ownerId=${id}&segment=not_contacted_90`)}>open all</button></div>
        {pack.quiet.top.length ? <ul className="rv-list">{pack.quiet.top.map((c) => (
          <li key={c.id}><div><button className="link" onClick={() => nav(`/clients/${c.id}`)}>{c.name}</button> <Tier t={c.tier} />
            <div className="small muted">{c.last_contacted_at ? `last spoken ${ago(c.last_contacted_at)}` : 'never logged in Sangam'}</div></div>
            <div className="r">{fc(c.total_aum)}</div></li>))}</ul> : <div className="small muted">Every client with money was spoken to in the last 90 days.</div>}
      </div>
      <div className="stack">
        <div className="panel">
          <div className="panel-t">Call lists waiting</div>
          <div className="panel-sub"><button className="link" onClick={() => nav(`/growth?tab=lists&userId=${id}`)}>Open their call lists</button></div>
          <ul className="rv-list">{LISTS.filter(([k]) => pack.attention[k]).map(([k, l]) => (
            <li key={k}><span>{l}</span><span className="r"><b>{num(pack.attention[k].n)}</b>{Number(pack.attention[k].value) ? <span className="small muted"> · {fc(pack.attention[k].value)}</span> : null}</span></li>))}</ul>
        </div>
        <div className="panel">
          <div className="panel-t">Top 10 clients · {pack.book.totals.top10Share != null ? `${num(pack.book.totals.top10Share)}% of the book` : ''}</div>
          <ul className="rv-list">{(pack.book.topClients || []).map((c) => (
            <li key={c.id}><button className="link" onClick={() => nav(`/clients/${c.id}`)}>{c.name}</button><span className="r">{fc(c.total_aum ?? c.aum)}</span></li>))}</ul>
        </div>
      </div>
    </div>
  );
}
