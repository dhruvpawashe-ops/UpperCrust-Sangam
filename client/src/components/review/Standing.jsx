// Where the RM ranks on every measure: strengths (top quarter) and concerns (bottom quarter), with a bar against the team.
import { useState } from 'react';
import { ThumbsDown, ThumbsUp } from 'lucide-react';
import { standings, strengthsAndConcerns } from './talkingPoints';

function Row({ x }) {
  const max = Math.max(Math.abs(Number(x.best?.[x.key]) || 0), Math.abs(Number(x.value) || 0), 1e-9);
  const w = Math.max(0, Math.min(100, (Math.abs(Number(x.value) || 0) / max) * 100));
  const avg = Math.max(0, Math.min(100, (Math.abs(Number(x.avg) || 0) / max) * 100));
  return (
    <li>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div>{x.label}</div>
        <div className="rv-bar" title={`Bar = this RM, line = team average${x.lower ? ' (lower is better)' : ''}`}><i style={{ width: `${w}%` }} /><b style={{ left: `${avg}%` }} /></div>
      </div>
      <div className="r"><b>{x.fmt(x.value)}</b><div className="small muted">#{x.rank} of {x.of} · avg {x.fmt(x.avg)}</div></div>
    </li>
  );
}

export default function Standing({ pack }) {
  const [all, setAll] = useState(false);
  const { strengths, concerns } = strengthsAndConcerns(pack);
  const every = standings(pack);
  return (
    <>
      <div className="g2">
        <div className="panel">
          <div className="panel-t"><ThumbsUp style={{ color: 'var(--green)' }} />Strengths · top quarter on {strengths.length} measure{strengths.length === 1 ? '' : 's'}</div>
          {strengths.length ? <ul className="rv-list">{strengths.slice(0, 8).map((x) => <Row key={x.key} x={x} />)}</ul> : <div className="small muted">Not in the top quarter on any measure.</div>}
        </div>
        <div className="panel">
          <div className="panel-t"><ThumbsDown style={{ color: 'var(--red)' }} />Concerns · bottom quarter on {concerns.length} measure{concerns.length === 1 ? '' : 's'}</div>
          {concerns.length ? <ul className="rv-list">{concerns.slice(0, 8).map((x) => <Row key={x.key} x={x} />)}</ul> : <div className="small muted">Not in the bottom quarter on any measure.</div>}
        </div>
      </div>
      <button className="link small no-print" onClick={() => setAll(!all)}>{all ? 'Hide' : 'Show'} rank on all {every.length} measures</button>
      {all && <div className="panel" style={{ marginTop: 8 }}><ul className="rv-list">{every.map((x) => <Row key={x.key} x={x} />)}</ul></div>}
    </>
  );
}
