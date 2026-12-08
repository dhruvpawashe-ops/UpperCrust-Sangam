// The big gold card that opens Today and the Command centre: one headline number, a split bar and its legend.
export default function Hero({ label, value, sub, parts = [], onPart, children }) {
  const total = parts.reduce((s, p) => s + p.value, 0) || 1;
  return (
    <div className="hero">
      <div className="hero-main">
        <div className="kc-lbl">{label}</div>
        <div className="big">{value}</div>
        <div className="sub">{sub}</div>
        {parts.length > 0 && (<>
          <div className="hero-bar">{parts.map((p) => <i key={p.key} style={{ width: `${(100 * p.value) / total}%`, background: p.color }} title={p.label} />)}</div>
          <div className="hero-leg">{parts.map((p) => (
            <span key={p.key} onClick={() => onPart?.(p)}><i style={{ background: p.color }} />{p.label} {Math.round((100 * p.value) / total)}%</span>))}</div>
        </>)}
      </div>
      <div className="hero-side">{children}</div>
    </div>
  );
}
