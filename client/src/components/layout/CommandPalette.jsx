// Ctrl+K: jump to any page or client by typing.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, User } from 'lucide-react';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { fc } from '../../lib/formatters';
import { allItems, visible } from './nav';

export default function CommandPalette({ onClose }) {
  const auth = useAuth();
  const nav = useNavigate();
  const [q, setQ] = useState('');
  const [clients, setClients] = useState([]);
  const [at, setAt] = useState(0);
  const input = useRef(null);
  useEffect(() => { input.current?.focus(); }, []);
  useEffect(() => {
    if (q.trim().length < 2 || !auth.can('investors.read')) { setClients([]); return undefined; }
    const t = setTimeout(() => api.get('/api/investors', { q: q.trim(), pageSize: 6 }).then((r) => setClients(r.rows)).catch(() => {}), 200);
    return () => clearTimeout(t);
  }, [q]); // eslint-disable-line react-hooks/exhaustive-deps
  const pages = useMemo(() => {
    const s = q.trim().toLowerCase();
    return allItems().filter((i) => visible(i, auth)).filter((i) => !s || `${i.label} ${i.hint || ''}`.toLowerCase().includes(s));
  }, [q, auth]);
  const rows = [...pages.map((p) => ({ k: p.href, icon: p.icon, t: p.label, d: p.hint, go: p.href })),
    ...clients.map((c) => ({ k: c.id, icon: User, t: c.name, d: `${c.household} · ${fc(c.total_aum)}`, go: `/clients/${c.id}` }))];
  const open = (r) => { nav(r.go); onClose(); };
  const key = (e) => {
    if (e.key === 'Escape') onClose();
    if (e.key === 'ArrowDown') { e.preventDefault(); setAt((a) => Math.min(rows.length - 1, a + 1)); }
    if (e.key === 'ArrowUp') { e.preventDefault(); setAt((a) => Math.max(0, a - 1)); }
    if (e.key === 'Enter' && rows[at]) open(rows[at]);
  };
  return (
    <div className="cmdk-ov" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="cmdk" role="dialog" aria-label="Jump to">
        <div className="cmdk-in"><Search size={19} color="var(--gold)" />
          <input ref={input} value={q} onChange={(e) => { setQ(e.target.value); setAt(0); }} onKeyDown={key} placeholder="Type a page or a client's name…" /></div>
        <div className="cmdk-list">
          {pages.length > 0 && <div className="cmdk-sec">Pages</div>}
          {rows.map((r, i) => (<div key={r.k}>
            {i === pages.length && clients.length > 0 && <div className="cmdk-sec">Clients</div>}
            <div className={`cmdk-item${i === at ? ' on' : ''}`} onMouseEnter={() => setAt(i)} onClick={() => open(r)}><r.icon />{r.t}<span className="d">{r.d}</span></div>
          </div>))}
          {rows.length === 0 && <div className="empty-sm">Nothing matches “{q}”.</div>}
        </div>
      </div>
    </div>
  );
}
