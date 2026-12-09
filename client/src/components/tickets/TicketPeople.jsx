// People kept informed on a ticket. Anyone on it can add colleagues; you can always take yourself off.
import toast from 'react-hot-toast';
import { X } from 'lucide-react';
import { api } from '../../lib/api';
import { Select } from '../ui/bits';

export default function TicketPeople({ t, watchers, directory, userId, canEdit, onChange }) {
  const taken = new Set([...watchers.map((w) => w.id), t.raised_by, t.assigned_to]);
  const add = async (id) => {
    if (!id) return;
    try { await api.post(`/api/tickets/${t.id}/watchers`, { userIds: [id] }); onChange(); } catch (e) { toast.error(e.message); }
  };
  const remove = async (id) => {
    try { await api.del(`/api/tickets/${t.id}/watchers/${id}`); onChange(); } catch (e) { toast.error(e.message); }
  };
  return (
    <div className="panel">
      <div className="panel-t">Kept informed</div>
      <div className="small muted" style={{ margin: '4px 0 8px' }}>They get a notification on every update.</div>
      <div className="chips">
        {watchers.length === 0 && <span className="small muted">Nobody else yet.</span>}
        {watchers.map((w) => (
          <span key={w.id} className="tag">{w.full_name}
            {(w.id === userId || canEdit) && <button type="button" className="tag-x" aria-label={`Remove ${w.full_name}`} onClick={() => remove(w.id)}><X /></button>}
          </span>))}
      </div>
      <Select value="" onChange={add} blank="Add a colleague…" options={directory.filter((u) => !taken.has(u.id)).map((u) => [u.id, u.full_name])} />
    </div>
  );
}
