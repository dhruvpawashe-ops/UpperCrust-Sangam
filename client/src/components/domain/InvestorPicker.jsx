// Type-ahead search over investors the user may see.
import { useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { fc } from '../../lib/formatters';

export default function InvestorPicker({ value, onChange }) {
  const [q, setQ] = useState(value?.name || '');
  const [rows, setRows] = useState([]);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (q.trim().length < 2 || q === value?.name) { setRows([]); return undefined; }
    const t = setTimeout(() => api.get('/api/investors', { q: q.trim(), pageSize: 12 }).then((r) => { setRows(r.rows); setOpen(true); }).catch(() => {}), 250);
    return () => clearTimeout(t);
  }, [q, value]);
  return (
    <div style={{ position: 'relative' }}>
      <input type="search" value={q} placeholder="Type an investor or family name…" onChange={(e) => { setQ(e.target.value); onChange(null); }} onFocus={() => rows.length && setOpen(true)} />
      {open && rows.length > 0 && (
        <div className="notif" style={{ top: 36, left: 0, right: 0, width: 'auto' }}>
          {rows.map((r) => (
            <div key={r.id} className="n" onMouseDown={() => { onChange(r); setQ(r.name); setOpen(false); }}>
              <div>{r.name}</div><div className="small muted">{r.household} · {fc(r.total_aum)} · {r.rm_name || 'House account'}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
