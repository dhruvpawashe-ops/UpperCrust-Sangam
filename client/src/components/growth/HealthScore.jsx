// Book health score: five parts worth 20 points each. Shows where the next points will come from.
import { HeartPulse } from 'lucide-react';
import { pct } from '../../lib/formatters';

const tone = (s) => (s >= 75 ? 'grn' : s >= 50 ? 'gold' : 'red');

export function ScoreRing({ score, size = 88 }) {
  const r = 38; const c = 2 * Math.PI * r;
  return (
    <svg viewBox="0 0 88 88" width={size} height={size} className={`ring ${tone(score)}`} role="img" aria-label={`Score ${score} of 100`}>
      <circle cx="44" cy="44" r={r} className="ring-bg" />
      <circle cx="44" cy="44" r={r} className="ring-fg" strokeDasharray={`${(c * score) / 100} ${c}`} transform="rotate(-90 44 44)" />
      <text x="44" y="50" textAnchor="middle">{score}</text>
    </svg>
  );
}

export default function HealthScore({ data }) {
  if (!data) return null;
  const next = [...data.parts].sort((a, b) => a.points - b.points)[0];
  return (
    <div className="panel hs">
      <div className="hs-top">
        <ScoreRing score={data.score} />
        <div>
          <div className="eyebrow" style={{ margin: 0 }}><HeartPulse />Book health score</div>
          <div className="hs-lead">{data.score} out of 100{data.small ? ' · small book, read with care' : ''}</div>
          <div className="small muted">Biggest gain available: <b>{next.label}</b> — {next.rule.toLowerCase()}.</div>
        </div>
      </div>
      <ul className="hs-parts">{data.parts.map((p) => (
        <li key={p.key}>
          <div className="hs-row"><span>{p.label}</span><b>{p.points}<small>/20</small></b></div>
          <div className="hs-bar"><i style={{ width: `${p.points * 5}%` }} /></div>
          <div className="small muted">{pct(p.value, 0)} {p.about}</div>
        </li>))}</ul>
    </div>
  );
}
