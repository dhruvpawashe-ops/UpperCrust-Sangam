// Edit an open ticket: subject, details, type, priority, due date, client and the money/scheme details.
import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { api } from '../../lib/api';
import { Modal } from '../ui/Overlay';
import { Field, Select } from '../ui/bits';
import InvestorPicker from '../domain/InvestorPicker';

const toLocal = (d) => { const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 16); };

export default function TicketEditModal({ t, onClose, onSaved }) {
  const [cats, setCats] = useState([]);
  const [inv, setInv] = useState(t.investor_id ? { id: t.investor_id, name: t.investor } : null);
  const [f, setF] = useState({ subject: t.subject, description: t.description || '', priority: t.priority, categoryId: String(t.category_id),
    dueAt: toLocal(t.due_at), amount: t.amount ?? '', amc: t.amc || '', folio: t.folio || '', scheme: t.scheme || '' });
  useEffect(() => { api.get('/api/tickets/categories').then(setCats); }, []);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e?.target ? e.target.value : e }));
  const save = async () => {
    if (f.subject.trim().length < 3) return toast.error('Subject needs at least 3 characters');
    const body = {};
    const put = (k, v, old) => { if (v !== old) body[k] = v; };
    put('subject', f.subject.trim(), t.subject);
    put('description', f.description || null, t.description || null);
    put('priority', f.priority, t.priority);
    put('categoryId', Number(f.categoryId), t.category_id);
    if (f.dueAt !== toLocal(t.due_at)) body.dueAt = new Date(f.dueAt).toISOString();
    put('amount', f.amount === '' ? null : Number(f.amount), t.amount == null ? null : Number(t.amount));
    put('amc', f.amc || null, t.amc || null); put('folio', f.folio || null, t.folio || null); put('scheme', f.scheme || null, t.scheme || null);
    put('investorId', inv?.id || null, t.investor_id || null);
    if (!Object.keys(body).length) return onClose();
    try { await api.patch(`/api/tickets/${t.id}`, body); toast.success('Ticket updated'); onSaved(); onClose(); } catch (e) { toast.error(e.message); }
  };
  return (
    <Modal title={`Edit ${t.number}`} onClose={onClose} wide
      footer={<><button className="btn btn-ghost" onClick={onClose}>Cancel</button><button className="btn btn-gold" onClick={save}>Save changes</button></>}>
      <Field label="Subject"><input type="text" value={f.subject} onChange={set('subject')} maxLength={200} /></Field>
      <Field label="Details"><textarea value={f.description} onChange={set('description')} /></Field>
      <div className="row2">
        <Field label="Type"><Select value={f.categoryId} onChange={set('categoryId')} options={cats.filter((c) => c.is_active || String(c.id) === f.categoryId).map((c) => [String(c.id), c.name])} /></Field>
        <Field label="Priority"><Select value={f.priority} onChange={set('priority')} options={['low', 'medium', 'high', 'critical']} /></Field>
      </div>
      <div className="row2">
        <Field label="Due by" hint="Changing it restarts the SLA clock"><input type="datetime-local" value={f.dueAt} onChange={set('dueAt')} /></Field>
        <Field label="Client"><InvestorPicker value={inv} onChange={setInv} /></Field>
      </div>
      <div className="row2">
        <Field label="Amount (₹)"><input type="number" min="0" value={f.amount} onChange={set('amount')} /></Field>
        <Field label="Scheme"><input type="text" value={f.scheme} onChange={set('scheme')} /></Field>
      </div>
      <div className="row2">
        <Field label="AMC"><input type="text" value={f.amc} onChange={set('amc')} /></Field>
        <Field label="Folio"><input type="text" value={f.folio} onChange={set('folio')} /></Field>
      </div>
    </Modal>
  );
}
