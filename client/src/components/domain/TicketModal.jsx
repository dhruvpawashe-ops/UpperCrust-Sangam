import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { api } from '../../lib/api';
import { Modal } from '../ui/Overlay';
import { Field, Select } from '../ui/bits';
import InvestorPicker from './InvestorPicker';

export default function TicketModal({ investor, onClose, onSaved }) {
  const [cats, setCats] = useState([]);
  const [inv, setInv] = useState(investor || null);
  const [f, setF] = useState({ categoryId: '', priority: '', subject: '', description: '', amount: '', amc: '', folio: '', scheme: '' });
  useEffect(() => { api.get('/api/tickets/categories').then(setCats); }, []);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e?.target ? e.target.value : e }));
  const cat = cats.find((c) => String(c.id) === String(f.categoryId));
  const save = async () => {
    if (!f.categoryId || f.subject.trim().length < 3) return toast.error('Choose a request type and add a subject');
    try {
      const t = await api.post('/api/tickets', {
        categoryId: Number(f.categoryId), priority: f.priority || undefined, subject: f.subject.trim(), description: f.description || undefined,
        investorId: inv?.id, amount: f.amount ? Number(f.amount) : undefined, amc: f.amc || undefined, folio: f.folio || undefined, scheme: f.scheme || undefined,
      });
      toast.success(`${t.number} raised — assigned to operations`); onSaved?.(t); onClose();
    } catch (e) { toast.error(e.message); }
  };
  return (
    <Modal title="Raise a service request" onClose={onClose} wide
      footer={<><button className="btn btn-ghost" onClick={onClose}>Cancel</button><button className="btn btn-gold" onClick={save}>Raise request</button></>}>
      <Field label="Investor">{investor ? <b>{investor.name}</b> : <InvestorPicker value={inv} onChange={setInv} />}</Field>
      <div className="row2">
        <Field label="Request type"><Select value={f.categoryId} onChange={set('categoryId')} blank="Choose…" options={cats.map((c) => [c.id, `${c.name} · ${c.sla_hours}h SLA`])} /></Field>
        <Field label="Priority"><Select value={f.priority} onChange={set('priority')} blank="Default for type" options={['low', 'medium', 'high', 'critical']} /></Field>
      </div>
      {cat?.checklist && <div className="notice">Ops will need: {cat.checklist}</div>}
      <Field label="Subject"><input type="text" value={f.subject} onChange={set('subject')} maxLength={200} /></Field>
      <Field label="Details for operations"><textarea value={f.description} onChange={set('description')} /></Field>
      <div className="row2">
        <Field label="Amount (₹)"><input type="number" min="0" value={f.amount} onChange={set('amount')} /></Field>
        <Field label="AMC"><input type="text" value={f.amc} onChange={set('amc')} /></Field>
      </div>
      <div className="row2">
        <Field label="Folio"><input type="text" value={f.folio} onChange={set('folio')} /></Field>
        <Field label="Scheme"><input type="text" value={f.scheme} onChange={set('scheme')} /></Field>
      </div>
    </Modal>
  );
}
