// Service request types: SLA hours, default priority, documents checklist.
import toast from 'react-hot-toast';
import { api } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import DataTable from '../ui/DataTable';
import Spinner from '../ui/Spinner';

export default function RequestTypes() {
  const { data, reload } = useApi(() => api.get('/api/tickets/categories', { all: '1' }), []);
  if (!data) return <Spinner />;
  const patch = async (c, body) => { try { await api.patch(`/api/tickets/categories/${c.id}`, body); toast.success('Saved'); reload(); } catch (e) { toast.error(e.message); } };
  const blurSave = (c, key, conv = (x) => x) => (e) => { const v = conv(e.target.value); if (v !== c[{ slaHours: 'sla_hours', checklist: 'checklist', name: 'name' }[key]]) patch(c, { [key]: v }); };
  return (
    <DataTable title="Service request types" sub="Edit a cell and click away to save" rows={data}
      cols={[
        { key: 'name', label: 'Type', render: (c) => <input type="text" defaultValue={c.name} onBlur={blurSave(c, 'name')} /> },
        { key: 'sla_hours', label: 'SLA hours', render: (c) => <input type="number" min="1" defaultValue={c.sla_hours} onBlur={blurSave(c, 'slaHours', Number)} style={{ width: 80 }} /> },
        { key: 'default_priority', label: 'Default priority', render: (c) => (
          <select value={c.default_priority} onChange={(e) => patch(c, { defaultPriority: e.target.value })}>{['low', 'medium', 'high', 'critical'].map((p) => <option key={p}>{p}</option>)}</select>) },
        { key: 'checklist', label: 'Documents needed', render: (c) => <input type="text" defaultValue={c.checklist || ''} onBlur={blurSave(c, 'checklist')} /> },
        { key: 'is_active', label: 'Active', render: (c) => <input type="checkbox" checked={c.is_active} onChange={() => patch(c, { isActive: !c.is_active })} style={{ width: 16 }} /> },
      ]} />
  );
}
