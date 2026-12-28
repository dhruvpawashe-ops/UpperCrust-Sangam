// Service request types: SLA hours, default priority, documents checklist, and who in operations handles each.
import toast from 'react-hot-toast';
import { api } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { useAuth } from '../../lib/auth';
import DataTable from '../ui/DataTable';
import Spinner from '../ui/Spinner';
import PeoplePicker from '../domain/PeoplePicker';

const OPS_ROLES = ['ops_executive', 'ops_manager'];

export default function RequestTypes() {
  const { directory } = useAuth();
  const { data, reload } = useApi(() => Promise.all([api.get('/api/tickets/categories', { all: '1' }), api.get('/api/tickets/handlers')]), []);
  if (!data) return <Spinner />;
  const [cats, handlers] = data;
  const ops = directory.filter((u) => OPS_ROLES.includes(u.role));
  const patch = async (c, body) => { try { await api.patch(`/api/tickets/categories/${c.id}`, body); toast.success('Saved'); reload(); } catch (e) { toast.error(e.message); } };
  const setWho = async (c, userIds) => {
    try { await api.put(`/api/tickets/categories/${c.id}/handlers`, { userIds }); toast.success(userIds.length ? 'Saved' : 'Goes to the whole ops team'); reload(); } catch (e) { toast.error(e.message); }
  };
  const blurSave = (c, key, conv = (x) => x) => (e) => { const v = conv(e.target.value); if (v !== c[{ slaHours: 'sla_hours', checklist: 'checklist', name: 'name' }[key]]) patch(c, { [key]: v }); };
  return (
    <DataTable title="Service request types" sub="Edit a cell and click away to save. Handled by: new tickets of that type go to the least busy of these people; leave empty for the whole ops team." rows={cats}
      cols={[
        { key: 'name', label: 'Type', render: (c) => <input type="text" defaultValue={c.name} onBlur={blurSave(c, 'name')} /> },
        { key: 'handlers', label: 'Handled by', render: (c) => (c.audience === 'anyone' ? <span className="small muted">Chosen when raised</span>
          : <div style={{ minWidth: 200 }}><PeoplePicker people={ops} value={(handlers[c.id] || []).map((u) => u.id)} onChange={(ids) => setWho(c, ids)} blank="Whole ops team" /></div>) },
        { key: 'sla_hours', label: 'SLA hours', render: (c) => <input type="number" min="1" defaultValue={c.sla_hours} onBlur={blurSave(c, 'slaHours', Number)} style={{ width: 80 }} /> },
        { key: 'default_priority', label: 'Default priority', render: (c) => (
          <select value={c.default_priority} onChange={(e) => patch(c, { defaultPriority: e.target.value })}>{['low', 'medium', 'high', 'critical'].map((p) => <option key={p}>{p}</option>)}</select>) },
        { key: 'checklist', label: 'Documents needed', render: (c) => <input type="text" defaultValue={c.checklist || ''} onBlur={blurSave(c, 'checklist')} /> },
        { key: 'is_active', label: 'Active', render: (c) => <input type="checkbox" checked={c.is_active} onChange={() => patch(c, { isActive: !c.is_active })} style={{ width: 16 }} /> },
      ]} />
  );
}
