// One ticket: what's needed, who has it, the conversation, files and history — and the buttons to move it on.
import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { useNavigate, useParams } from 'react-router-dom';
import { Pencil } from 'lucide-react';
import AppShell from '../components/layout/AppShell';
import Spinner from '../components/ui/Spinner';
import { Pri, Select, Status } from '../components/ui/bits';
import TicketActions, { Stars } from '../components/tickets/TicketActions';
import TicketEditModal from '../components/tickets/TicketEditModal';
import TicketFiles from '../components/tickets/TicketFiles';
import TicketPeople from '../components/tickets/TicketPeople';
import TicketConversation from '../components/tickets/TicketConversation';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useApi } from '../lib/useApi';
import { dueIn, fc, fdt, label } from '../lib/formatters';
import { TICKET_ACTIVE } from '../lib/labels';

const EVENT_WORD = { edited: 'Edited', watchers_added: 'People added', file_added: 'File added', file_removed: 'File removed', reopened: 'Reopened' };

// People a ticket can be handed to: the operations team first, then everyone else.
const OPS_ROLES = ['ops_executive', 'ops_manager'];
const handOver = (dir) => [...dir].sort((a, b) => OPS_ROLES.includes(b.role) - OPS_ROLES.includes(a.role) || a.full_name.localeCompare(b.full_name))
  .map((u) => [u.id, OPS_ROLES.includes(u.role) ? `${u.full_name} · Operations` : u.full_name]);

export default function TicketDetail() {
  const { id } = useParams();
  const nav = useNavigate();
  const { user, can, directory } = useAuth();
  const { data, reload, refresh } = useApi(() => api.get(`/api/tickets/${id}`), [id]);
  const [editing, setEditing] = useState(false);
  // Keep the chat and status fresh while the page is open and on screen.
  useEffect(() => {
    const tick = setInterval(() => { if (document.visibilityState === 'visible') refresh(); }, 12000);
    return () => clearInterval(tick);
  }, [refresh]);
  if (!data) return <AppShell title="Ticket"><Spinner /></AppShell>;
  const t = data.ticket;
  const perms = data.can || {};
  const active = TICKET_ACTIVE.includes(t.status);
  const isManager = ['admin', 'ops_manager'].includes(user.role);
  const assign = async (assigneeId) => {
    if (!assigneeId) return;
    try { await api.post(`/api/tickets/${id}/assign`, { assigneeId }); toast.success('Assigned'); reload(); } catch (e) { toast.error(e.message); }
  };
  const due = dueIn(t.due_at);
  const others = directory.filter((u) => u.id !== user.id);

  return (
    <AppShell title={`${t.number} · ${t.subject}`} subtitle={`${t.category} · raised by ${t.raised_by_name} on ${fdt(t.created_at)}${t.edited_at ? ' · edited' : ''}`}
      actions={perms.edit && <button className="btn btn-sm" onClick={() => setEditing(true)}><Pencil />Edit</button>}>
      <div className="g21">
        <div className="stack">
          <div className="panel">
            <div className="btn-row">
              <Status s={t.status} /><Pri p={t.priority} />
              {active && <span className={t.sla_breached ? 'neg' : due.tone}>{t.sla_breached ? 'SLA breached' : `SLA ${due.text}`}{t.sla_paused_at ? ' · paused' : ''}</span>}
              {t.escalation_level > 0 && <span className="bdg bdg-red">Escalated L{t.escalation_level}</span>}
            </div>
            {t.description && <p style={{ whiteSpace: 'pre-wrap', marginTop: 10 }}>{t.description}</p>}
            {t.checklist && <div className="notice" style={{ marginTop: 10 }}>Needed: {t.checklist}</div>}
            {t.resolution_note && (t.status === 'cancelled' && t.resolution_note === 'Withdrawn'
              ? <div className="notice">Withdrawn by the person who raised it.</div>
              : <div className={`notice ${t.status === 'cancelled' ? '' : 'grn'}`}>{t.status === 'cancelled' ? 'Withdrawn' : 'Resolution'}: {t.resolution_note}</div>)}
            {t.rating && <div className="btn-row" style={{ marginTop: 8 }}><Stars value={t.rating} size={16} /><span className="small muted">{t.rating_note || 'Rated by the raiser'}</span></div>}
            <TicketActions t={t} can={perms} onDone={reload} />
          </div>
          <TicketConversation t={t} comments={data.comments} people={others} userId={user.id} canInternal={can('tickets.work')} onPosted={refresh} />
        </div>
        <div className="stack">
          <div className="panel">
            <div className="panel-t">Details</div>
            <dl className="kv" style={{ marginTop: 8 }}>
              <dt>Client</dt><dd>{t.investor ? <span className="link" onClick={() => nav(`/clients/${t.investor_id}`)}>{t.investor}</span> : '—'}</dd>
              <dt>Client's RM</dt><dd>{t.rm_name || '—'}</dd>
              <dt>With</dt><dd>{perms.work && active ? <Select value={t.assigned_to || ''} onChange={assign} blank="Unassigned" options={handOver(directory)} /> : t.assignee || 'Unassigned'}</dd>
              <dt>Raised by</dt><dd>{t.raised_by_name}</dd>
              <dt>Due</dt><dd>{fdt(t.due_at)}</dd>
              {t.amount && <><dt>Amount</dt><dd>{fc(t.amount)}</dd></>}
              {t.amc && <><dt>AMC</dt><dd>{t.amc}</dd></>}{t.folio && <><dt>Folio</dt><dd>{t.folio}</dd></>}{t.scheme && <><dt>Scheme</dt><dd>{t.scheme}</dd></>}
              {t.reopen_count > 0 && <><dt>Reopened</dt><dd>{t.reopen_count} times</dd></>}
            </dl>
          </div>
          <TicketPeople t={t} watchers={data.watchers || []} directory={others} userId={user.id} canEdit={perms.edit} onChange={reload} />
          <TicketFiles t={t} files={data.attachments || []} userId={user.id} isManager={isManager} onChange={reload} />
          <div className="panel">
            <div className="panel-t">History</div>
            <ul className="timeline" style={{ marginTop: 10 }}>{data.events.map((e, i) => (
              <li key={i}><b>{e.to_status ? label(e.to_status) : EVENT_WORD[e.event] || label(e.event)}</b>
                <div className="small muted">{e.actor || 'System'} · {fdt(e.created_at)}{e.meta?.note ? ` — ${e.meta.note}` : ''}{e.meta?.name ? ` — ${e.meta.name}` : ''}</div></li>))}</ul>
          </div>
        </div>
      </div>
      {editing && <TicketEditModal t={t} onClose={() => setEditing(false)} onSaved={reload} />}
    </AppShell>
  );
}
