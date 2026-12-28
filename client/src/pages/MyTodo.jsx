// Ops to-do: everything you have been asked to do, by anyone, in person or on a call. Note it down in seconds,
// break it into steps, move it along, tick it off. The ops manager switches to the whole team and its board.
import { useState } from 'react';
import toast from 'react-hot-toast';
import AppShell from '../components/layout/AppShell';
import KPICard from '../components/ui/KPICard';
import Spinner from '../components/ui/Spinner';
import { Empty, Seg, Select } from '../components/ui/bits';
import QuickAdd from '../components/todo/QuickAdd';
import TodoRow from '../components/todo/TodoRow';
import TodoDrawer from '../components/todo/TodoDrawer';
import TeamBoard from '../components/todo/TeamBoard';
import { BUCKETS, bucket, dayLabel } from '../components/todo/when';
import { api } from '../lib/api';
import { useApi } from '../lib/useApi';
import { useAuth } from '../lib/auth';
import { useFilters } from '../lib/useFilters';
import { ListChecks } from 'lucide-react';
import { num } from '../lib/formatters';

const TEAM_VIEWERS = ['ops_manager', 'admin', 'head', 'management'];
const FOCUS = { overdue: (t) => t.overdue, today: (t) => bucket(t) === 'today', waiting: (t) => !!t.waiting_on, urgent: (t) => ['high', 'critical'].includes(t.priority) };
const matches = (t, q) => `${t.title} ${t.description || ''} ${t.investor || ''} ${t.given_by_label || ''} ${t.ticket_number || ''}`.toLowerCase().includes(q);

export default function MyTodo() {
  const { user } = useAuth();
  const team = TEAM_VIEWERS.includes(user.role);
  const [f, set] = useFilters({ view: 'mine', status: 'open' });
  const [q, setQ] = useState('');
  const [openId, setOpenId] = useState(null);
  const showTeam = f.view === 'ops';
  const { data, reload } = useApi(() => api.get('/api/tasks', { view: f.view, status: f.status, assigneeId: showTeam ? f.person : undefined }),
    [f.view, f.status, f.person]);
  const done = async (t) => {
    try {
      const r = await api.patch(`/api/tasks/${t.id}`, { status: 'done' });
      const told = t.given_by && t.given_by !== user.id ? ` ${t.given_by_label.split(' ')[0]} has been told.` : '';
      toast.success(`Done ✓${told}${r?.next_due_at ? ` Next one due ${dayLabel(r.next_due_at)}.` : ''}`);
      reload();
    } catch (e) { toast.error(e.message); }
  };
  const all = data || [];
  const givers = [...new Map(all.filter((t) => t.given_by_label).map((t) => [t.given_by_label, t.given_by_label])).keys()].sort();
  const term = q.trim().toLowerCase();
  const rows = all.filter((t) => (!f.focus || !FOCUS[f.focus] || FOCUS[f.focus](t)) && (!f.giver || t.given_by_label === f.giver) && (!term || matches(t, term)));
  const pick = (k) => set({ focus: f.focus === k ? undefined : k });

  return (
    <AppShell title={showTeam ? 'Ops team to-do' : 'My to-do'} subtitle="Note down every task you’re given, by anyone, so nothing slips">
      <div className="toolbar">
        {team && <Seg options={[['mine', 'Mine'], ['ops', 'Ops team']]} value={f.view} onChange={(v) => set({ view: v, focus: undefined, person: undefined })} />}
        <Seg options={[['open', 'To do'], ['closed', 'Done']]} value={f.status} onChange={(v) => set({ status: v, focus: undefined })} />
        <input type="search" placeholder="Search tasks, clients, tickets…" value={q} onChange={(e) => setQ(e.target.value)} style={{ maxWidth: 260 }} aria-label="Search tasks" />
        {givers.length > 1 && <Select value={f.giver || ''} onChange={(v) => set({ giver: v || undefined })} blank="Given by anyone" options={givers.map((g) => [g, g])} />}
      </div>
      {showTeam && <TeamBoard value={f.person} onPick={(person) => set({ person })} />}
      {f.view === 'mine' && f.status === 'open' && <QuickAdd onAdded={reload} />}
      {!data ? <Spinner /> : (<>
        {f.status === 'open' && all.length > 0 && (
          <div className="cards c5">
            <KPICard label="To do" value={num(all.length)} variant="gold" onClick={() => set({ focus: undefined })} active={!f.focus} />
            <KPICard label="Overdue" value={num(all.filter(FOCUS.overdue).length)} variant="red" onClick={() => pick('overdue')} active={f.focus === 'overdue'} />
            <KPICard label="Due today" value={num(all.filter(FOCUS.today).length)} variant="amb" onClick={() => pick('today')} active={f.focus === 'today'} />
            <KPICard label="Urgent" value={num(all.filter(FOCUS.urgent).length)} onClick={() => pick('urgent')} active={f.focus === 'urgent'} />
            <KPICard label="Waiting on others" value={num(all.filter(FOCUS.waiting).length)} onClick={() => pick('waiting')} active={f.focus === 'waiting'} />
          </div>)}
        {!rows.length ? (
          <Empty icon={ListChecks} title={f.status === 'open' ? (f.focus || term || f.giver ? 'Nothing here' : 'Nothing to do') : 'Nothing done in the last 60 days'}>
            {f.status === 'open' && !f.focus && !term && f.view === 'mine' ? 'When someone asks you for something, type it in the box above so it isn’t forgotten.' : null}
          </Empty>
        ) : f.status === 'open' ? (
          BUCKETS.map(([k, l]) => {
            const xs = rows.filter((t) => bucket(t) === k);
            return xs.length ? (
              <section key={k} className="td-group">
                <h3 className={`td-h${k === 'overdue' ? ' late' : ''}`}>{l} <span>{xs.length}</span></h3>
                <ul className="td-list">{xs.map((t) => <TodoRow key={t.id} t={t} team={showTeam} onOpen={() => setOpenId(t.id)} onDone={done} />)}</ul>
              </section>) : null;
          })
        ) : (
          <ul className="td-list">{rows.map((t) => <TodoRow key={t.id} t={t} team={showTeam} onOpen={() => setOpenId(t.id)} onDone={done} />)}</ul>
        )}
      </>)}
      {openId && <TodoDrawer id={openId} onClose={() => setOpenId(null)} onChanged={reload} />}
    </AppShell>
  );
}
