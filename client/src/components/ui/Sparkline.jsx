// A tiny trend line for tables: green when it ends above where it started, red when below.
import { C } from '../../lib/theme';

export default function Sparkline({ values, width = 90, height = 26 }) {
  const v = values.filter((x) => x !== null && x !== undefined);
  if (v.length < 2) return <span className="muted small">—</span>;
  const lo = Math.min(...v); const hi = Math.max(...v); const span = hi - lo || 1;
  const pts = v.map((x, i) => `${(i / (v.length - 1)) * (width - 4) + 2},${height - 3 - ((x - lo) / span) * (height - 6)}`).join(' ');
  const color = v.at(-1) >= v[0] ? C.good : C.bad;
  return (
    <svg width={width} height={height} aria-hidden="true">
      <polyline points={pts} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={pts.split(' ').at(-1).split(',')[0]} cy={pts.split(' ').at(-1).split(',')[1]} r="2.5" fill={color} />
    </svg>
  );
}
