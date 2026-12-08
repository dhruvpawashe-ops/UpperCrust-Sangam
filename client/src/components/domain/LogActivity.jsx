import { useState } from 'react';
import toast from 'react-hot-toast';
import { api } from '../../lib/api';
import { toLocalInput, fromLocalInput } from '../../lib/formatters';
import { Modal } from '../ui/Overlay';
import { Field } from '../ui/bits';

const TYPES = [['call', 'Call'], ['meeting', 'Meeting'], ['whatsapp', 'WhatsApp'], ['email', 'Email'], ['review', 'Review'], ['note', 'Note']];
const OUTCOMES = [['connected', 'Connected'], ['not_reachable', 'Not reachable'], ['interested', 'Interested'], ['not_interested', 'Not interested'],
  ['follow_up', 'Follow up'], ['committed', 'Committed'], ['completed', 'Completed']];

export default function LogActivity({ investor, lead, opportunity, onClose, onSaved }) {
  const [f, setF] = useState({ type: 'call', outcome: 'connected', subject: opportunity ? opportunity.title : '', notes: '', occurredAt: toLocalInput(), amount: '', fuTitle: '', fuDue: '' });
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const save = async () => {
    if (f.subject.trim().length < 2) return toast.error('Add a short summary');
    if (f.fuTitle && !f.fuDue) return toast.error('Pick a due date for the follow-up');
    setBusy(true);
    try {
      const r = await api.post('/api/activities', {
        type: f.type, outcome: f.outcome || undefined, subject: f.subject.trim(), notes: f.notes || undefined,
        occurredAt: fromLocalInput(f.occurredAt), amountCommitted: f.amount ? Number(f.amount) : undefined,
        investorId: investor?.id, leadId: lead?.id, opportunityId: opportunity?.id,
        followUp: f.fuTitle ? { title: f.fuTitle, dueAt: fromLocalInput(f.fuDue) } : undefined,
      });
      toast.success(r.followUp ? 'Saved — follow-up task created' : 'Interaction saved');
      onSaved?.(r); onClose();
    } catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };
  return (
    <Modal title={`Log interaction · ${investor?.name || lead?.name}`} onClose={onClose} wide
      footer={<><button className="btn btn-ghost" onClick={onClose}>Cancel</button><button className="btn btn-gold" disabled={busy} onClick={save}>Save interaction</button></>}>
      {opportunity && <div className="notice">Action: <b>{opportunity.title}</b></div>}
      <Field label="Type"><div className="chips">{TYPES.map(([k, t]) => <label key={k} className="chip"><input type="radio" name="t" checked={f.type === k} onChange={() => setF((x) => ({ ...x, type: k }))} /><span>{t}</span></label>)}</div></Field>
      <Field label="Outcome"><div className="chips">{OUTCOMES.map(([k, t]) => <label key={k} className="chip"><input type="radio" name="o" checked={f.outcome === k} onChange={() => setF((x) => ({ ...x, outcome: k }))} /><span>{t}</span></label>)}</div></Field>
      <Field label="Summary"><input type="text" value={f.subject} onChange={set('subject')} maxLength={200} placeholder="e.g. Agreed to start ₹10,000 SIP from January" /></Field>
      <Field label="Notes"><textarea value={f.notes} onChange={set('notes')} maxLength={5000} /></Field>
      <div className="row2">
        <Field label="When"><input type="datetime-local" value={f.occurredAt} onChange={set('occurredAt')} /></Field>
        <Field label="Amount committed (₹)"><input type="number" min="0" value={f.amount} onChange={set('amount')} /></Field>
      </div>
      <div className="row2">
        <Field label="Follow-up (optional)"><input type="text" value={f.fuTitle} onChange={set('fuTitle')} placeholder="e.g. Send SIP form" /></Field>
        <Field label="Follow-up due"><input type="datetime-local" value={f.fuDue} onChange={set('fuDue')} /></Field>
      </div>
    </Modal>
  );
}
