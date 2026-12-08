// KPI card. `variant`: gold | grn | red | amb. Clickable cards filter or open the thing they count.
export default function KPICard({ label, value, sub, variant = '', onClick, active, icon: Icon }) {
  return (
    <div className={`kc${variant ? ` ${variant}` : ''}${active ? ' kc-active' : ''}`} onClick={onClick}
      role={onClick ? 'button' : undefined} tabIndex={onClick ? 0 : undefined}
      onKeyDown={onClick ? (e) => { if (e.key === 'Enter') onClick(); } : undefined}>
      <div className="kc-lbl">{Icon && <Icon size={14} />}{label}</div>
      <div className="kc-val">{value}</div>
      {sub && <div className="kc-sub">{sub}</div>}
    </div>
  );
}
