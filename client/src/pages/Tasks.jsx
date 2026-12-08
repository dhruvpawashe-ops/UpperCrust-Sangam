import { useState } from 'react';
import toast from 'react-hot-toast';
import { useNavigate } from 'react-router-dom';
import AppShell from '../components/layout/AppShell';
import KPICard from '../components/ui/KPICard';
import Spinner from '../components/ui/Spinner';
import DataTable from '../components/ui/DataTable';
import { ChartCard, BarChart, RED, GOLD } from '../components/ui/Charts';
import { Pri, Seg, Status } from '../components/ui/bits';
import TaskModal from '../components/domain/TaskModal';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useApi } from '../lib/useApi';
import { useFilters } from '../lib/useFilters';
import { dueIn, fdate, num, todayIST } from '../lib/formatters';

export default function Tasks() {
  const nav = useNavigate();
  const { isManager } = useAuth();
  const [f, set] = useFilters({ view: 'mine', status: 'open' });
  const [modal, setModal] = useState(false);
  const { data, reload } = useApi(() => api.get('/api/tasks', { view: f.view, status: f.status, assigneeId: f.assigneeId, overdue: f.overdue }), [f.view, f.status, f.assigneeId, f.overdue]);
  const update = async (t, patch) => { try { await api.patch(`/api/tasks/${t.id}`, patch); toast.success(patch.status === 'done' ? 'Done ✓' : 'Updated'); reload(); } catch (e) { toast.error(e.message); } };
  const rows = data || [];
  const today = todayIST();
  const byA = Object.values(rows.reduce((m, t) => { const k = t.assigned_to; m[k] = m[k] || { id: k, name: t.assignee, open: 0, overdue: 0 }; m[k].open += 1; if (t.overdue) m[k].overdue += 1; return m; }, {}));

  return (
    <AppShell title="Tasks" subtitle="Follow-ups from calls, reviews and service requests"
      actions={<button className="btn btn-gold btn-sm" onClick={() => setModal(true)}>+ New task</button>}>
      <div className="toolbar">
        <Seg options={[['mine', 'Mine'], ['delegated', 'I assigned'], ...(isManager() ? [['all', 'Team']] : [])]} value={f.view} onChange={(v) => set({ view: v, assigneeId: undefined })} />
        <Seg options={[['open', 'Open'], ['closed', 'Done']]} value={f.status} onChange={(v) => set({ status: v })} />
        {f.assigneeId && <span className="tag want">{byA.find((a) => a.id === f.assigneeId)?.name || 'One person'} <span className="link" onClick={() => set({ assigneeId: undefined })}>✕</span></span>}
      </div>
      {!data ? <Spinner /> : (<>
        {f.status === 'open' && (
          <div className="cards c4">
            <KPICard label="Open" value={num(rows.length)} variant="gold" onClick={() => set({ overdue: undefined })} active={!f.overdue} />
            <KPICard label="Overdue" value={num(rows.filter((t) => t.overdue).length)} variant="red" onClick={() => set({ overdue: f.overdue ? undefined : 'true' })} active={!!f.overdue} />
            <KPICard label="Due today" value={num(rows.filter((t) => t.due_at.slice(0, 10) === today).length)} variant="amb" />
            <KPICard label="High priority" value={num(rows.filter((t) => ['high', 'critical'].includes(t.priority)).length)} />
          </div>
        )}
        {f.view !== 'mine' && byA.length > 1 && (
          <ChartCard title="Open tasks by person · click to filter" height={Math.max(160, byA.length * 24)}>
            <BarChart horizontal stacked labels={byA.map((a) => a.name)} format={num} onPick={(i) => set({ assigneeId: byA[i].id })}
              datasets={[{ label: 'On time', data: byA.map((a) => a.open - a.overdue), backgroundColor: GOLD }, { label: 'Overdue', data: byA.map((a) => a.overdue), backgroundColor: RED }]} />
          </ChartCard>
        )}
        <DataTable rows={rows} empty={f.status === 'open' ? 'Nothing open — nice work.' : 'No completed tasks.'} initialSort={{ key: 'due_at', dir: 'asc' }}
          cols={[
            { key: 'chk', label: '', render: (t) => (['open', 'in_progress'].includes(t.status)
              ? <input type="checkbox" title="Mark done" style={{ width: 16, height: 16, accentColor: 'var(--gold2)' }} onChange={() => update(t, { status: 'done' })} /> : '✓') },
            { key: 'title', label: 'Task', render: (t) => <><b>{t.title}</b>{t.description && <div className="small muted">{t.description.slice(0, 120)}</div>}</> },
            { key: 'investor', label: 'For', render: (t) => (t.investor ? <span className="link" onClick={() => nav(`/clients/${t.investor_id}`)}>{t.investor}</span> : t.lead || '—') },
            { key: 'assignee', label: 'Owner', render: (t) => <>{t.assignee}{t.created_by_name && t.created_by_name !== t.assignee && <div className="small muted">from {t.created_by_name}</div>}</> },
            { key: 'priority', label: 'Priority', render: (t) => <Pri p={t.priority} /> },
            { key: 'due_at', label: 'Due', sort: true, render: (t) => (f.status === 'open' ? <span className={dueIn(t.due_at).tone}>{dueIn(t.due_at).text}</span> : fdate(t.completed_at)) },
            { key: 'status', label: '', render: (t) => (t.status === 'open' ? <button className="btn btn-ghost btn-xs" onClick={() => update(t, { status: 'in_progress' })}>Start</button> : <Status s={t.status} />) },
          ]} />
      </>)}
      {modal && <TaskModal onClose={() => setModal(false)} onSaved={reload} />}
    </AppShell>
  );
}
