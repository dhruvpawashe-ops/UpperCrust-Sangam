import { useState } from 'react';
import toast from 'react-hot-toast';
import { useNavigate, useParams } from 'react-router-dom';
import AppShell from '../components/layout/AppShell';
import Spinner from '../components/ui/Spinner';
import { Pri, Select, Status } from '../components/ui/bits';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useApi } from '../lib/useApi';
import { dueIn, fc, fdt, label } from '../lib/formatters';
import { TICKET_ACTIVE, TICKET_FLOW } from '../lib/labels';

const VERB = { in_progress: 'Start work', pending_client: 'Waiting on client', pending_amc: 'Waiting on someone else', resolved: 'Resolve', closed: 'Close', cancelled: 'Cancel ticket' };

export default function TicketDetail() {
  const { id } = useParams();
  const nav = useNavigate();
  const { user, can, directory } = useAuth();
  const { data, reload } = useApi(() => api.get(`/api/tickets/${id}`), [id]);
  const [note, setNote] = useState('');
  const [comment, setComment] = useState('');
  const [internal, setInternal] = useState(false);
  if (!data) return <AppShell title="Ticket"><Spinner /></AppShell>;
  const t = data.ticket;
  const mineToWork = t.assigned_to === user.id;
  const work = mineToWork || can('tickets.assign');
  const next = (TICKET_FLOW[t.status] || []).filter((s) => work || ['cancelled', 'closed'].includes(s) || (s === 'in_progress' && t.status === 'resolved'));
  const go = async (status) => {
    if (status === 'resolved' && note.trim().length < 3) return toast.error('Add a resolution note for the RM');
    try { await api.post(`/api/tickets/${id}/transition`, { status, note: note || undefined }); setNote(''); toast.success(`Moved to ${label(status)}`); reload(); } catch (e) { toast.error(e.message); }
  };
  const assign = async (assigneeId) => { if (!assigneeId) return; try { await api.post(`/api/tickets/${id}/assign`, { assigneeId }); toast.success('Assigned'); reload(); } catch (e) { toast.error(e.message); } };
  const post = async () => {
    if (!comment.trim()) return;
    try { await api.post(`/api/tickets/${id}/comments`, { body: comment.trim(), isInternal: internal }); setComment(''); reload(); } catch (e) { toast.error(e.message); }
  };
  const due = dueIn(t.due_at);

  return (
    <AppShell title={`${t.number} · ${t.subject}`} subtitle={`${t.category} · raised by ${t.raised_by_name} on ${fdt(t.created_at)}`}>
      <div className="g21">
        <div className="stack">
          <div className="panel">
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <Status s={t.status} /><Pri p={t.priority} />
              {TICKET_ACTIVE.includes(t.status) && <span className={t.sla_breached ? 'neg' : due.tone}>{t.sla_breached ? 'SLA breached' : `SLA ${due.text}`}{t.sla_paused_at ? ' · paused' : ''}</span>}
              {t.escalation_level > 0 && <span className="bdg bdg-red">Escalated L{t.escalation_level}</span>}
            </div>
            {t.description && <p style={{ whiteSpace: 'pre-wrap', marginTop: 10 }}>{t.description}</p>}
            {t.checklist && <div className="notice" style={{ marginTop: 10 }}>Needed: {t.checklist}</div>}
            {t.resolution_note && <div className="notice grn">Resolution: {t.resolution_note}</div>}
            {next.length > 0 && (<>
              <textarea placeholder={next.includes('resolved') ? 'Resolution / status note (required to resolve)' : 'Note (optional)'} value={note} onChange={(e) => setNote(e.target.value)} style={{ marginTop: 10 }} />
              <div style={{ display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>{next.map((s) => (
                <button key={s} className={`btn btn-sm ${s === 'resolved' || s === 'closed' ? 'btn-green' : s === 'cancelled' ? 'btn-ghost' : 'btn-gold'}`} onClick={() => go(s)}>
                  {s === 'in_progress' && t.status === 'resolved' ? 'Reopen' : VERB[s]}</button>))}</div>
            </>)}
          </div>
          <div className="panel">
            <div className="panel-t">Conversation</div>
            <div style={{ marginTop: 8 }}>{data.comments.length === 0 && <div className="small muted">No messages yet.</div>}
              {data.comments.map((c) => (
                <div key={c.id} className={`comment${c.is_internal ? ' internal' : ''}`}><div className="small muted">{c.author} · {fdt(c.created_at)}{c.is_internal ? ' · ops only' : ''}</div><div style={{ whiteSpace: 'pre-wrap' }}>{c.body}</div></div>))}</div>
            <textarea placeholder="Write a message…" value={comment} onChange={(e) => setComment(e.target.value)} />
            <div style={{ display: 'flex', gap: 8, marginTop: 6, alignItems: 'center' }}>
              {can('tickets.work') && <label className="chk"><input type="checkbox" checked={internal} onChange={(e) => setInternal(e.target.checked)} /> Internal (ops only)</label>}
              <button className="btn btn-gold btn-sm" style={{ marginLeft: 'auto' }} onClick={post}>Send</button>
            </div>
          </div>
        </div>
        <div className="stack">
          <div className="panel">
            <div className="panel-t">Details</div>
            <dl className="kv" style={{ marginTop: 8 }}>
              <dt>Client</dt><dd>{t.investor ? <span className="link" onClick={() => nav(`/clients/${t.investor_id}`)}>{t.investor}</span> : '—'}</dd>
              <dt>Client's RM</dt><dd>{t.rm_name || '—'}</dd>
              <dt>With</dt><dd>{work && TICKET_ACTIVE.includes(t.status) ? <Select value={t.assigned_to} onChange={assign} blank="Unassigned" options={directory.map((u) => [u.id, u.full_name])} /> : t.assignee || 'Unassigned'}</dd>
              <dt>Raised by</dt><dd>{t.raised_by_name}</dd>
              <dt>Due</dt><dd>{fdt(t.due_at)}</dd>
              {t.amount && <><dt>Amount</dt><dd>{fc(t.amount)}</dd></>}
              {t.amc && <><dt>AMC</dt><dd>{t.amc}</dd></>}{t.folio && <><dt>Folio</dt><dd>{t.folio}</dd></>}{t.scheme && <><dt>Scheme</dt><dd>{t.scheme}</dd></>}
              <dt>Reopened</dt><dd>{t.reopen_count} times</dd>
            </dl>
          </div>
          <div className="panel">
            <div className="panel-t">History</div>
            <ul className="timeline" style={{ marginTop: 10 }}>{data.events.map((e, i) => (
              <li key={i}><b>{e.to_status ? label(e.to_status) : label(e.event)}</b><div className="small muted">{e.actor || 'System'} · {fdt(e.created_at)}{e.meta?.note ? ` — ${e.meta.note}` : ''}</div></li>))}</ul>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
