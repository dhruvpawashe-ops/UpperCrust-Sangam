import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell } from 'lucide-react';
import { api } from '../../lib/api';
import { ago } from '../../lib/formatters';

export default function Notifications() {
  const [data, setData] = useState({ items: [], unread: 0 });
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const box = useRef(null);
  const load = useCallback(() => api.get('/api/notifications').then(setData).catch(() => {}), []);

  useEffect(() => { load(); const t = setInterval(load, 60_000); return () => clearInterval(t); }, [load]);
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  const openItem = async (n) => {
    await api.post('/api/notifications/read', { ids: [n.id] }).catch(() => {});
    setOpen(false); load();
    if (n.link) navigate(n.link);
  };

  return (
    <div ref={box} style={{ position: 'relative' }}>
      <button className="hdr-btn sq" data-tour="alerts" onClick={() => { setOpen((o) => !o); if (!open) load(); }} aria-label="Alerts" title="Alerts">
        <Bell />{data.unread > 0 && <span className="hdr-dot">{data.unread > 99 ? '99+' : data.unread}</span>}
      </button>
      {open && (
        <div className="notif">
          <div className="notif-hd">Alerts
            {data.items.length > 0 && <span className="link" style={{ marginLeft: 'auto', fontSize: 13, fontWeight: 500 }}
              onClick={async () => { await api.post('/api/notifications/read', { ids: 'all' }); load(); }}>Mark all read</span>}
          </div>
          {data.items.length === 0 ? <div className="empty-sm">You're all caught up.</div> : data.items.map((n) => (
            <div key={n.id} className={`n${n.is_read ? '' : ' unread'}`} onClick={() => openItem(n)}>
              <div>{n.title}</div>{n.body && <div className="small muted">{n.body}</div>}<div className="small muted">{ago(n.created_at)}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
