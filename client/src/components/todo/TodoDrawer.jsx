// A task opened up: move it along (status, progress, what it is waiting on), post updates, see the history,
// and fix the details.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { api } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { useAuth } from '../../lib/auth';
import { ago, fdt, roleName } from '../../lib/formatters';
import { Drawer } from '../ui/Overlay';
import Spinner from '../ui/Spinner';
import { Field } from '../ui/bits';
import GivenBy from './GivenBy';
import Steps from './Steps';
import InvestorPicker from '../domain/InvestorPicker';
import { at6pm, dateOnly, dayLabel } from './when';

const STATUSES = [['open', 'Not started'], ['in_progress', 'In progress'], ['done', 'Done']];
const STATUS_TEXT = { open: 'not started', in_progress: 'in progress', done: 'done', cancelled: 'cancelled' };

function History({ rows, task }) {
  return (
    <ol className="td-hist">
      {rows.map((u) => (
        <li key={u.id}>
          <div className="td-hist-h"><b>{u.by || 'Sangam'}</b><span title={fdt(u.created_at)}>{ago(u.created_at)}</span></div>
          {(u.status || u.progress !== null || u.waiting_on !== null) && (
            <div className="td-hist-c">
              {[u.status && `Marked ${STATUS_TEXT[u.status]}`, u.progress !== null && !u.status && `${u.progress}% done`,
                u.waiting_on !== null && (u.waiting_on ? `Waiting on ${u.waiting_on}` : 'No longer waiting')].filter(Boolean).join(' · ')}
            </div>)}
          {u.note && <p>{u.note}</p>}
        </li>))}
      <li><div className="td-hist-h"><b>{task.created_by_name || 'Sangam'}</b><span title={fdt(task.created_at)}>{ago(task.created_at)}</span></div>
        <div className="td-hist-c">Added the task{task.given_by_label ? `, given by ${task.given_by_label}` : ''}</div></li>
    </ol>
  );
}

const REPEATS = [['', 'Doesn’t repeat'], ['daily', 'Every day'], ['weekly', 'Every week'], ['monthly', 'Every month']];

function Details({ t, onSave, canReassign }) {
  const { directory } = useAuth();
  const [f, setF] = useState({ title: t.title, description: t.description || '', day: dateOnly(t.due_at), urgent: ['high', 'critical'].includes(t.priority),
    given: { id: t.given_by, name: t.given_by ? null : t.given_by_name }, givenOn: t.given_on || '', assignedTo: t.assigned_to,
    repeat: t.repeat || '', client: t.investor_id ? { id: t.investor_id, name: t.investor } : null, ticketId: t.ticket_id || '' });
  const { data: tickets } = useApi(() => api.get('/api/tickets', { view: 'active' }), []);
  const ops = directory.filter((u) => u.role?.startsWith('ops_'));
  const save = () => onSave({ title: f.title.trim(), description: f.description || null, dueAt: at6pm(f.day), priority: f.urgent ? 'high' : 'medium',
    givenBy: f.given.id, givenByName: f.given.name?.trim() || null, givenOn: f.givenOn || null,
    repeat: f.repeat || null, investorId: f.client?.id || null, ticketId: f.ticketId || null,
    ...(canReassign && f.assignedTo !== t.assigned_to ? { assignedTo: f.assignedTo } : {}) });
  return (
    <div className="td-sec">
      <Field label="Task"><input type="text" value={f.title} maxLength={200} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
      <Field label="Details"><textarea value={f.description} maxLength={2000} onChange={(e) => setF({ ...f, description: e.target.value })} placeholder="Folio, client, AMC, anything you need to remember" /></Field>
      <div className="row2">
        <Field label="Given by"><GivenBy value={f.given} onChange={(given) => setF({ ...f, given })} /></Field>
        <Field label="Given on"><input type="date" value={f.givenOn} onChange={(e) => setF({ ...f, givenOn: e.target.value })} /></Field>
      </div>
      <div className="row2">
        <Field label="Due"><input type="date" value={f.day} onChange={(e) => setF({ ...f, day: e.target.value })} /></Field>
        {canReassign ? (
          <Field label="Who does it"><select value={f.assignedTo} onChange={(e) => setF({ ...f, assignedTo: e.target.value })}>
            {ops.map((u) => <option key={u.id} value={u.id}>{u.full_name} · {roleName(u.role)}</option>)}</select></Field>
        ) : <span />}
      </div>
      <div className="row2">
        <Field label="Repeats"><select value={f.repeat} onChange={(e) => setF({ ...f, repeat: e.target.value })}>{REPEATS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
        <Field label="Ticket (optional)"><select value={f.ticketId} onChange={(e) => setF({ ...f, ticketId: e.target.value })}>
          <option value="">None</option>
          {t.ticket_id && !(tickets || []).some((k) => k.id === t.ticket_id) && <option value={t.ticket_id}>{t.ticket_number}</option>}
          {(tickets || []).map((k) => <option key={k.id} value={k.id}>{k.number} · {k.subject.slice(0, 50)}</option>)}</select></Field>
      </div>
      <Field label="Client (optional)"><InvestorPicker value={f.client} onChange={(client) => setF({ ...f, client })} /></Field>
      <label className="td-urgent"><input type="checkbox" checked={f.urgent} onChange={(e) => setF({ ...f, urgent: e.target.checked })} /> Urgent</label>
      <div className="row" style={{ marginTop: 12 }}><button type="button" className="btn btn-gold btn-sm" onClick={save}>Save changes</button></div>
    </div>
  );
}

export default function TodoDrawer({ id, onClose, onChanged }) {
  const { user } = useAuth();
  const { data: t, reload } = useApi(() => api.get(`/api/tasks/${id}`), [id]);
  const [note, setNote] = useState('');
  const [wait, setWait] = useState(null);
  const [prog, setProg] = useState(null);
  const [edit, setEdit] = useState(false);
  const send = async (patch, ok) => {
    try {
      const r = await api.patch(`/api/tasks/${id}`, patch);
      if (r?.next_due_at) toast.success(`Done ✓ The next one is due ${dayLabel(r.next_due_at)}`); else if (ok) toast.success(ok);
      reload(); onChanged(); return true;
    } catch (e) { toast.error(e.message); return false; }
  };
  if (!t) return <Drawer title="Task" onClose={onClose}><Spinner /></Drawer>;
  const closed = ['done', 'cancelled'].includes(t.status);
  const p = prog ?? t.progress;
  const w = wait ?? t.waiting_on ?? '';
  const sub = [t.given_by_label ? `From ${t.given_by_label}` : 'Own task', t.given_on && `given ${dayLabel(`${t.given_on}T12:00:00+05:30`)}`,
    t.assigned_to !== user.id && `for ${t.assignee}`].filter(Boolean).join(' · ');
  // The ops manager and leadership move anyone's work; people in operations pass their own to a teammate.
  const canReassign = ['ops_manager', 'admin', 'head', 'management'].includes(user.role) || (user.role === 'ops_executive' && t.assigned_to === user.id);
  return (
    <Drawer title={t.title} sub={sub} onClose={onClose}>
      {t.description && !edit && <p className="td-desc">{t.description}</p>}
      {(t.investor || t.ticket_number || t.repeat) && !edit && (
        <div className="td-links">
          {t.investor && <Link to={`/clients/${t.investor_id}`}>{t.investor}</Link>}
          {t.ticket_number && <Link to={`/requests/${t.ticket_id}`}>{t.ticket_number} · {t.ticket_subject}</Link>}
          {t.repeat && <span>Repeats {({ daily: 'every day', weekly: 'every week', monthly: 'every month' })[t.repeat]}</span>}
        </div>)}
      <div className="td-sec">
        <div className="td-lbl">Status</div>
        <div className="td-chips" role="radiogroup" aria-label="Status">
          {STATUSES.map(([k, l]) => <button key={k} type="button" role="radio" aria-checked={t.status === k} className={t.status === k ? 'on' : ''}
            onClick={() => t.status !== k && send({ status: k }, k === 'done' ? 'Done ✓' : 'Updated')}>{l}</button>)}
        </div>
        <div className={`td-due-line${t.overdue ? ' late' : ''}`}>{closed ? `Closed ${dayLabel(t.completed_at)}` : `${t.overdue ? 'Was due' : 'Due'} ${dayLabel(t.due_at)}, 6 pm`}</div>
      </div>
      <Steps t={t} onChanged={() => { reload(); onChanged(); }} />
      {!closed && (<>
        {t.steps.length === 0 && <div className="td-sec">
          <div className="td-lbl">How far along <b>{p}%</b></div>
          <input type="range" min="0" max="100" step="10" value={p} aria-label="Progress" className="td-range"
            onChange={(e) => setProg(Number(e.target.value))}
            onPointerUp={() => prog !== null && prog !== t.progress && send({ progress: prog }).then(() => setProg(null))}
            onKeyUp={() => prog !== null && prog !== t.progress && send({ progress: prog }).then(() => setProg(null))} />
        </div>}
        <div className="td-sec">
          <div className="td-lbl">Waiting on someone?</div>
          <div className="td-inline">
            <input type="text" value={w} maxLength={200} placeholder="e.g. CAMS, the client’s signature, Head’s approval" onChange={(e) => setWait(e.target.value)} />
            {w !== (t.waiting_on || '') && <button type="button" className="btn btn-gold btn-sm" onClick={() => send({ waitingOn: w.trim() || null }, 'Saved').then(() => setWait(null))}>Save</button>}
            {t.waiting_on && w === t.waiting_on && <button type="button" className="btn btn-ghost btn-sm" onClick={() => send({ waitingOn: null }, 'Not waiting any more').then(() => setWait(null))}>Not waiting now</button>}
          </div>
        </div>
      </>)}
      <div className="td-sec">
        <div className="td-lbl">Add an update</div>
        <textarea value={note} maxLength={2000} onChange={(e) => setNote(e.target.value)} placeholder="What’s the latest? e.g. Called CAMS, they need a fresh cheque copy" />
        <div className="row" style={{ marginTop: 8 }}>
          <button type="button" className="btn btn-gold btn-sm" disabled={!note.trim()} onClick={() => send({ note: note.trim() }, 'Update added').then((ok) => ok && setNote(''))}>Add update</button>
        </div>
      </div>
      <div className="td-sec">
        <div className="td-lbl">History</div>
        <History rows={t.updates} task={t} />
      </div>
      <div className="td-sec td-foot">
        <button type="button" className="link small" onClick={() => setEdit(!edit)}>{edit ? 'Close editing' : 'Edit details'}</button>
        {!closed && <button type="button" className="link small danger" onClick={() => window.confirm('Cancel this task? It moves to Done as cancelled.') && send({ status: 'cancelled' }, 'Cancelled')}>Cancel task</button>}
        {t.status === 'cancelled' && <button type="button" className="link small" onClick={() => send({ status: 'open' }, 'Reopened')}>Reopen</button>}
      </div>
      {edit && <Details t={t} canReassign={canReassign} onSave={(d) => send(d, 'Saved').then((ok) => ok && setEdit(false))} />}
    </Drawer>
  );
}
