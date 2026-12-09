// One saved review meeting: what was said, the numbers on the day, and the agreed actions with their progress.
// The leader who held it can edit the notes and add actions; the RM reads it.
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { CalendarPlus, Pencil, Printer, Trash2 } from 'lucide-react';
import AppShell from '../components/layout/AppShell';
import Spinner from '../components/ui/Spinner';
import { Notice } from '../components/ui/bits';
import { Stars } from '../components/tickets/TicketActions';
import { ActionList } from '../components/review/PastMeetings';
import MeetingForm from '../components/review/MeetingForm';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useApi } from '../lib/useApi';
import { fc, fdate, num, pct } from '../lib/formatters';

const SNAP = [['aum', 'Book (AUM)', fc], ['live_sip', 'Live SIP', fc], ['clients', 'Clients', num], ['sip_clients', 'SIP clients', num],
  ['score', 'Health score', num], ['net_sip_fy', 'Net SIP FY', fc], ['bounce_rate', 'Bounce rate', (v) => pct(v, 2)],
  ['quiet', 'Not spoken to (90d)', num], ['overdue_tasks', 'Overdue tasks', num]];

export default function MeetingDetail() {
  const { id } = useParams();
  const nav = useNavigate();
  const { user, can } = useAuth();
  const { data: m, error, reload } = useApi(() => api.get(`/api/meetings/${id}`), [id]);
  const [edit, setEdit] = useState(null);
  if (error) return <AppShell title="Review meeting"><Notice tone="red">{error.message}</Notice></AppShell>;
  if (!m) return <AppShell title="Review meeting"><Spinner /></AppShell>;
  const mine = can('meetings.manage') && (m.held_by === user.id || user.role === 'admin');

  const save = async () => {
    try {
      await api.patch(`/api/meetings/${id}`, { rating: edit.rating || null, strengths: edit.strengths || null, concerns: edit.concerns || null,
        notes: edit.notes || null, nextMeeting: edit.nextMeeting || null, actions: edit.actions.filter((a) => a.title.trim().length >= 3) });
      toast.success('Meeting updated'); setEdit(null); reload();
    } catch (e) { toast.error(e.message); }
  };
  const remove = async () => {
    if (!window.confirm('Delete this meeting? The tasks it created stay on the RM’s list.')) return;
    try { await api.del(`/api/meetings/${id}`); toast.success('Meeting deleted'); nav('/cockpit?tab=meetings'); } catch (e) { toast.error(e.message); }
  };
  const s = m.snapshot || {};
  const done = m.actions.filter((a) => a.status === 'done').length;

  return (
    <AppShell title={`Review meeting · ${m.rm_name}`} subtitle={`${fdate(m.held_on)} with ${m.held_by_name} · period ${fdate(m.period_from)} – ${fdate(m.period_to)}`}
      actions={<>
        <button className="btn btn-sm" onClick={() => window.print()}><Printer />Print</button>
        {can('meetings.manage') && <button className="btn btn-sm" onClick={() => nav(`/review/${m.rm_id}`)}><CalendarPlus />New meeting</button>}
        {mine && !edit && <button className="btn btn-sm" onClick={() => setEdit({ strengths: m.strengths || '', concerns: m.concerns || '', notes: m.notes || '', rating: m.rating || 0,
          nextMeeting: m.next_meeting ? m.next_meeting.slice(0, 10) : '', actions: [] })}><Pencil />Edit</button>}
        {mine && <button className="btn btn-ghost btn-sm" onClick={remove} title="Delete"><Trash2 /></button>}
      </>}>
      <div className="rv-kpis">{SNAP.filter(([k]) => s[k] != null).map(([k, l, f]) => <div className="rv-kpi" key={k}><div className="l">{l}</div><div className="v" style={{ fontSize: 16 }}>{f(s[k])}</div></div>)}</div>
      <div className="small muted" style={{ marginTop: -8, marginBottom: 14 }}>Numbers as they stood on the day of the meeting.</div>

      {edit ? (
        <div className="panel">
          <MeetingForm value={edit} onChange={setEdit} />
          <div className="small muted" style={{ marginTop: 8 }}>New actions are added to the ones already agreed.</div>
          <div className="btn-row" style={{ marginTop: 14 }}><button className="btn btn-gold" onClick={save}>Save changes</button><button className="btn" onClick={() => setEdit(null)}>Cancel</button></div>
        </div>
      ) : (<>
        <div className="g2">
          <div className="panel"><div className="panel-t" style={{ color: 'var(--green)' }}>Strengths</div><div style={{ whiteSpace: 'pre-line', marginTop: 8 }}>{m.strengths || <span className="muted">—</span>}</div></div>
          <div className="panel"><div className="panel-t" style={{ color: 'var(--red)' }}>Concerns</div><div style={{ whiteSpace: 'pre-line', marginTop: 8 }}>{m.concerns || <span className="muted">—</span>}</div></div>
        </div>
        <div className="panel"><div className="panel-t">Discussion notes</div><div style={{ whiteSpace: 'pre-line', marginTop: 8 }}>{m.notes || <span className="muted">—</span>}</div></div>
        <div className="g2">
          <div className="panel"><div className="panel-t">Rating</div><div style={{ marginTop: 8 }}>{m.rating ? <Stars value={m.rating} size={20} /> : <span className="muted">Not rated</span>}</div></div>
          <div className="panel"><div className="panel-t">Next review meeting</div><div style={{ marginTop: 8, fontSize: 18, fontWeight: 600 }}>{fdate(m.next_meeting)}</div></div>
        </div>
      </>)}
      <div className="panel">
        <div className="panel-t">Agreed actions · {done}/{m.actions.length} done</div>
        <div className="panel-sub">Each is a task on {m.rm_id === user.id ? 'your' : `${m.rm_name}’s`} to-do list</div>
        <ActionList actions={m.actions} />
      </div>
    </AppShell>
  );
}
