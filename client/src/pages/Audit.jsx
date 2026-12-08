import AppShell from '../components/layout/AppShell';
import Spinner from '../components/ui/Spinner';
import DataTable from '../components/ui/DataTable';
import { Select } from '../components/ui/bits';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useApi } from '../lib/useApi';
import { useFilters } from '../lib/useFilters';
import { fdt, label } from '../lib/formatters';

const ENTITIES = ['investor', 'user', 'import_batch', 'ticket', 'opportunity', 'review', 'contest', 'target', 'rm_code', 'lead', 'task', 'crosssell'];
const brief = (o) => (o ? Object.entries(o).slice(0, 4).map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : v}`).join(' · ') : '');

export default function Audit() {
  const { directory } = useAuth();
  const [f, set] = useFilters({});
  const { data } = useApi(() => api.get('/api/audit', { entity: f.entity, actorId: f.actorId, limit: 300 }), [f.entity, f.actorId]);
  return (
    <AppShell title="Audit trail" subtitle="Tamper-evident record of every change, export and PAN view">
      <div className="toolbar">
        <Select value={f.entity} onChange={(v) => set({ entity: v })} blank="All records" options={ENTITIES} />
        <Select value={f.actorId} onChange={(v) => set({ actorId: v })} blank="Anyone" options={directory.map((u) => [u.id, u.full_name])} />
      </div>
      {!data ? <Spinner /> : (
        <DataTable rows={data} maxHeight={700}
          cols={[
            { key: 'at', label: 'When', render: (r) => <span className="small">{fdt(r.at)}</span> },
            { key: 'actor', label: 'Who', render: (r) => r.actor || 'System' },
            { key: 'action', label: 'Action', render: (r) => <b>{label(r.action)}</b> },
            { key: 'entity', label: 'Record', render: (r) => <>{label(r.entity)}<div className="small muted">{String(r.entity_id || '').slice(0, 36)}</div></> },
            { key: 'after', label: 'Detail', render: (r) => <span className="small muted">{brief(r.after) || brief(r.before)}</span> },
            { key: 'ip', label: 'IP', render: (r) => <span className="small muted">{r.ip}</span> },
          ]} />
      )}
    </AppShell>
  );
}
