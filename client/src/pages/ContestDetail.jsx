import { useState } from 'react';
import toast from 'react-hot-toast';
import { useParams } from 'react-router-dom';
import AppShell from '../components/layout/AppShell';
import KPICard from '../components/ui/KPICard';
import Spinner from '../components/ui/Spinner';
import DataTable from '../components/ui/DataTable';
import { ChartCard, BarChart, GOLD } from '../components/ui/Charts';
import { Progress, Status } from '../components/ui/bits';
import { Modal } from '../components/ui/Overlay';
import RmDrawer from '../components/domain/RmDrawer';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useApi } from '../lib/useApi';
import { fc, fdate, num } from '../lib/formatters';
import { C } from '../lib/theme';

export default function ContestDetail() {
  const { id } = useParams();
  const { user, can } = useAuth();
  const [rm, setRm] = useState(null);
  const [cancel, setCancel] = useState(false);
  const [reason, setReason] = useState('');
  const { data, reload } = useApi(() => api.get(`/api/contests/${id}`), [id]);
  if (!data) return <AppShell title="Contest"><Spinner /></AppShell>;
  const c = data.contest;
  const v = (x) => (x === null || x === undefined ? '—' : c.money ? fc(x) : num(x));
  const rows = [...data.rows].sort((a, b) => (a.rank ?? 999) - (b.rank ?? 999));
  const daysLeft = Math.max(0, Math.ceil((new Date(`${c.end_date}T23:59:59+05:30`) - Date.now()) / 864e5));
  const finish = async () => { try { await api.post(`/api/contests/${id}/finish`); toast.success('Contest closed and results frozen'); reload(); } catch (e) { toast.error(e.message); } };
  const doCancel = async () => { try { await api.post(`/api/contests/${id}/cancel`, { reason }); toast.success('Cancelled'); setCancel(false); reload(); } catch (e) { toast.error(e.message); } };
  return (
    <AppShell title={c.title} subtitle={`${c.metric_label} · ${fdate(c.start_date)} – ${fdate(c.end_date)} · launched by ${c.created_by_name}`}
      actions={can('contests.manage') && c.status === 'live' && <><button className="btn btn-ghost btn-sm" onClick={finish}>Finish now</button><button className="btn btn-ghost btn-sm" onClick={() => setCancel(true)}>Cancel</button></>}>
      <div className="cards c4">
        <KPICard label="Status" value={<Status s={c.status} text={c.phase} />} sub={c.phase === 'running' ? `${daysLeft} days left` : c.cancel_reason || ''} />
        <KPICard label="Leader" value={rows[0]?.rank ? rows[0].full_name : '—'} sub={rows[0]?.rank ? v(rows[0].value) : 'No results yet'} variant="gold" />
        <KPICard label="Prize" value={c.prize || '—'} variant="grn" />
        <KPICard label={data.me ? 'You' : 'Target per RM'} value={data.me ? `#${data.me.rank ?? '—'}` : v(c.target_value)} sub={data.me ? v(data.me.value) : ''} variant="amb" />
      </div>
      {c.description && <div className="notice">{c.description}</div>}
      {data.basis && <div className="small muted" style={{ marginBottom: 8 }}>{data.basis.single ? `NJ figures read from the report of ${fdate(data.basis.endDate)}.` : `NJ figures compare the reports of ${fdate(data.basis.startDate)} and ${fdate(data.basis.endDate)}.`}</div>}
      {rows.every((r) => r.value === null) && <div className="notice">No scores yet. {c.metric_label} comes from the NJ report — the leaderboard fills in when the next report inside the contest window is uploaded.</div>}
      <div className="g21">
        <ChartCard title="Leaderboard · click a bar for details" height={Math.max(240, rows.length * 28)}>
          <BarChart horizontal labels={rows.map((r) => r.full_name)} values={rows.map((r) => (c.money ? (r.value ?? 0) / 1e5 : r.value ?? 0))} format={c.money ? (x) => `₹${Number(x).toFixed(2)} L` : num}
            colors={rows.map((r) => (r.id === user.id ? C.me : GOLD))} onPick={(i) => setRm(rows[i])} />
        </ChartCard>
        <DataTable rows={rows} rowClass={(r) => (r.id === user.id ? 'me' : '')} onRowClick={setRm}
          cols={[
            { key: 'rank', label: '#', render: (r) => <span className={`rank r${r.rank}`}>{r.rank ?? '–'}</span> },
            { key: 'full_name', label: 'RM', render: (r) => <>{r.full_name}<div className="small muted">{r.branch}</div></> },
            { key: 'value', label: 'Score', align: 'r', render: (r) => v(r.value) },
            ...(c.target_value ? [{ key: 'pct', label: 'Of target', render: (r) => <Progress value={r.pct} /> }] : []),
          ]} />
      </div>
      {rm && <RmDrawer rm={rm} onClose={() => setRm(null)} />}
      {cancel && <Modal title="Cancel contest" onClose={() => setCancel(false)} footer={<button className="btn btn-red" onClick={doCancel}>Cancel contest</button>}>
        <textarea placeholder="Reason (RMs will see it)" value={reason} onChange={(e) => setReason(e.target.value)} /></Modal>}
    </AppShell>
  );
}
