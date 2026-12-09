// Every review meeting held (leaders) or your own (RMs), with how the agreed actions are going.
import { useNavigate } from 'react-router-dom';
import { CalendarPlus } from 'lucide-react';
import DataTable from '../../components/ui/DataTable';
import Spinner from '../../components/ui/Spinner';
import { Empty, Select } from '../../components/ui/bits';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { useApi } from '../../lib/useApi';
import { useFilters } from '../../lib/useFilters';
import { fdate, num, todayIST } from '../../lib/formatters';

const stars = (n) => (n ? '★'.repeat(n) + '☆'.repeat(5 - n) : '—');

export default function Meetings() {
  const nav = useNavigate();
  const { can } = useAuth();
  const lead = can('meetings.manage');
  const [f, set] = useFilters({ rmId: '' });
  const { data: people } = useApi(() => (lead ? api.get('/api/cockpit/grid') : Promise.resolve(null)), [lead]);
  const { data } = useApi(() => api.get('/api/meetings', { rmId: f.rmId || undefined }), [f.rmId]);
  if (!data) return <Spinner />;
  // RMs whose next meeting date has passed with no newer meeting.
  const latest = {};
  for (const m of data) if (!latest[m.rm_id]) latest[m.rm_id] = m;
  const due = Object.values(latest).filter((m) => m.next_meeting && m.next_meeting.slice(0, 10) <= todayIST());

  return (
    <>
      {lead && <div className="toolbar">
        <Select value={f.rmId} onChange={(v) => set({ rmId: v || '' })} blank="All RMs" options={(people?.rows || []).map((r) => [r.id, r.full_name])} />
        {f.rmId && <button className="btn btn-gold btn-sm" onClick={() => nav(`/review/${f.rmId}`)}><CalendarPlus />New meeting</button>}
      </div>}
      {lead && due.length > 0 && <div className="notice amb" style={{ marginBottom: 12 }}><div>
        Follow-up meeting due: {due.map((m, i) => <span key={m.id}>{i ? ', ' : ''}<button className="link" onClick={() => nav(`/review/${m.rm_id}`)}>{m.rm_name}</button> ({fdate(m.next_meeting)})</span>)}
      </div></div>}
      {!data.length ? <Empty title="No review meetings yet">{lead ? 'Open the RM grid and click an RM to start one.' : 'Notes from your review meetings will show here.'}</Empty> : (
        <DataTable rows={data} onRowClick={(m) => nav(`/meetings/${m.id}`)} exportName="Review meetings"
          cols={[
            { key: 'held_on', label: 'Held on', sort: true, render: (m) => fdate(m.held_on) },
            { key: 'rm_name', label: 'RM', sort: true, render: (m) => <b>{m.rm_name}</b> },
            { key: 'held_by_name', label: 'Held by' },
            { key: 'period', label: 'Period discussed', render: (m) => `${fdate(m.period_from)} – ${fdate(m.period_to)}` },
            { key: 'rating', label: 'Rating', sort: true, render: (m) => <span className="stars-txt">{stars(m.rating)}</span> },
            { key: 'actions', label: 'Actions', align: 'r', render: (m) => (m.actions ? <>{num(m.actions_done)}/{num(m.actions)} done{m.actions_overdue ? <span className="bdg bdg-red" style={{ marginLeft: 6 }}>{m.actions_overdue} late</span> : null}</> : '—') },
            { key: 'next_meeting', label: 'Next meeting', sort: true, render: (m) => fdate(m.next_meeting) },
          ]} />
      )}
    </>
  );
}
