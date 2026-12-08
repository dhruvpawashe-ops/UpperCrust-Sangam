// NJ Partner/Employee names → Sangam users. New names are linked automatically on each import; change any mapping here.
import toast from 'react-hot-toast';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { useApi } from '../../lib/useApi';
import { fc, num } from '../../lib/formatters';
import DataTable from '../ui/DataTable';
import Spinner from '../ui/Spinner';

export default function Codes() {
  const { salesPeople, reload: reloadDir } = useAuth();
  const { data, reload } = useApi(() => api.get('/api/org/rm-codes'), []);
  if (!data) return <Spinner />;
  const assign = async (code, userId) => {
    try { const r = await api.put(`/api/org/rm-codes/${encodeURIComponent(code)}`, { userId: userId || null }); toast.success(`Moved ${num(r.investorsMoved ?? 0)} investors`); reload(); } catch (e) { toast.error(e.message); }
  };
  const autoLink = async () => {
    try { const r = await api.post('/api/org/rm-codes/auto-link'); toast.success(`Linked ${r.linked} · ${r.created} new logins · ${r.house} house accounts`); reload(); reloadDir(); } catch (e) { toast.error(e.message); }
  };
  const unlinked = data.filter((c) => !c.user_id && !c.is_house).length;
  return (<>
    <div className="lede">Each name in the NJ report's Partner/Employee column belongs to one person. Sangam links them automatically (same person spelled differently is merged; firm and branch codes stay as house accounts). Change a mapping here and every client, open action and ticket under that name moves with it.</div>
    <DataTable title="NJ names" sub={unlinked ? `${unlinked} not linked` : 'all linked'} rows={data}
      actions={<button className="btn btn-gold btn-sm" onClick={autoLink}>Auto-link now</button>}
      cols={[
        { key: 'display_code', label: 'Name in NJ report', sort: true, render: (c) => <><b>{c.display_code}</b>{c.auto_linked && <span className="small muted"> · auto</span>}</> },
        { key: 'investors', label: 'Investors', align: 'r', sort: true, render: (c) => num(c.investors) },
        { key: 'aum', label: 'AUM', align: 'r', sort: true, render: (c) => fc(c.aum) },
        { key: 'user_id', label: 'Belongs to', render: (c) => (
          <select value={c.user_id || ''} onChange={(e) => assign(c.code, e.target.value)} style={{ minWidth: 200 }}>
            <option value="">{c.is_house ? 'House account (no RM)' : '— not linked —'}</option>
            {salesPeople.map((u) => <option key={u.id} value={u.id}>{u.full_name}</option>)}
          </select>) },
      ]} />
  </>);
}
