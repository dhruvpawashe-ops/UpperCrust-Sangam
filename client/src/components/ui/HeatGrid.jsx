// A grid of coloured cells, darker for bigger values. rows/cols are [key, label]; value(rowKey, colKey) gives a number,
// or null for no data. With showZero, a 0 is drawn as a real (pale) cell rather than a blank one.
export default function HeatGrid({ rows, cols, value, format = (v) => v, hue = 210, empty = '', showZero = false }) {
  const all = rows.flatMap(([r]) => cols.map(([c]) => value(r, c) || 0));
  const max = Math.max(1, ...all);
  return (
    <div style={{ overflowX: 'auto' }}>
      <table className="heatmap">
        <thead><tr><th />{cols.map(([k, l]) => <th key={k}>{l}</th>)}</tr></thead>
        <tbody>{rows.map(([r, rl]) => (
          <tr key={r}><td><b>{rl}</b></td>{cols.map(([c]) => {
            const raw = value(r, c); const v = raw || 0; const t = v / max;
            const on = showZero ? raw !== null && raw !== undefined : v !== 0;
            return <td key={c} className={on ? 'heat' : 'heat na'} title={`${rl} · ${on ? format(v) : 'no data'}`}
              style={on ? { background: `hsl(${hue}, 60%, ${94 - t * 48}%)`, color: t > 0.6 ? '#fff' : undefined } : undefined}>{on ? format(v) : empty}</td>;
          })}</tr>))}</tbody>
      </table>
    </div>
  );
}
