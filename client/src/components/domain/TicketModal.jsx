// Raise a ticket: to the operations team (auto-assigned) or straight to a named colleague.
// prefill = { category: code, subject, description, amount, scheme, priority } lets other pages (e.g. a SIP bounce) start it.
import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { roleName } from '../../lib/formatters';
import { Modal } from '../ui/Overlay';
import { Field, Seg, Select } from '../ui/bits';
import InvestorPicker from './InvestorPicker';
import PeoplePicker from './PeoplePicker';

export default function TicketModal({ investor, prefill, onClose, onSaved }) {
  const { user, directory } = useAuth();
  const [to, setTo] = useState('ops');
  const [cats, setCats] = useState([]);
  const [inv, setInv] = useState(investor || null);
  const [f, setF] = useState({ categoryId: '', assigneeId: '', priority: prefill?.priority || '', subject: prefill?.subject || '',
    description: prefill?.description || '', amount: prefill?.amount ?? '', amc: '', folio: '', scheme: prefill?.scheme || '' });
  const [watchers, setWatchers] = useState([]);
  useEffect(() => {
    api.get('/api/tickets/categories').then((list) => {
      setCats(list);
      const pick = prefill?.category && list.find((c) => c.code === prefill.category);
      if (pick) setF((x) => ({ ...x, categoryId: String(pick.id) }));
    });
  }, []);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e?.target ? e.target.value : e }));
  const shown = cats.filter((c) => (to === 'ops' ? c.audience !== 'anyone' : c.audience === 'anyone'));
  const cat = cats.find((c) => String(c.id) === String(f.categoryId));
  const people = directory.filter((u) => u.id !== user.id);
  const save = async () => {
    if (!f.categoryId || f.subject.trim().length < 3) return toast.error('Choose a type and add a subject');
    if (to === 'person' && !f.assigneeId) return toast.error('Choose who this is for');
    try {
      const t = await api.post('/api/tickets', {
        categoryId: Number(f.categoryId), priority: f.priority || undefined, subject: f.subject.trim(), description: f.description || undefined,
        investorId: inv?.id, assigneeId: to === 'person' ? f.assigneeId : undefined, watcherIds: watchers.length ? watchers : undefined,
        amount: f.amount ? Number(f.amount) : undefined, amc: f.amc || undefined, folio: f.folio || undefined, scheme: f.scheme || undefined,
      });
      toast.success(`${t.number} raised`); onSaved?.(t); onClose();
    } catch (e) { toast.error(e.message); }
  };
  return (
    <Modal title="Raise a ticket" onClose={onClose} wide
      footer={<><button className="btn btn-ghost" onClick={onClose}>Cancel</button><button className="btn btn-gold" onClick={save}>Raise ticket</button></>}>
      <Field label="Send to">
        <Seg options={[['ops', 'Operations team'], ['person', 'A colleague']]} value={to} onChange={(v) => { setTo(v); setF((x) => ({ ...x, categoryId: '' })); }} />
      </Field>
      <div className="row2">
        {to === 'person' && <Field label="Who is it for?"><Select value={f.assigneeId} onChange={set('assigneeId')} blank="Choose a person…" options={people.map((u) => [u.id, `${u.full_name} · ${roleName(u.role)}`])} /></Field>}
        <Field label="Type"><Select value={f.categoryId} onChange={set('categoryId')} blank="Choose…" options={shown.map((c) => [c.id, `${c.name} · ${c.sla_hours}h`])} /></Field>
        <Field label="Priority"><Select value={f.priority} onChange={set('priority')} blank="Normal for this type" options={['low', 'medium', 'high', 'critical']} /></Field>
      </div>
      {cat?.checklist && <div className="notice">Needed: {cat.checklist}</div>}
      <Field label="Subject"><input type="text" value={f.subject} onChange={set('subject')} maxLength={200} placeholder="One line on what you need" /></Field>
      <Field label="Details"><textarea value={f.description} onChange={set('description')} /></Field>
      <Field label="Keep others informed (optional)" hint="They get every update on this ticket">
        <PeoplePicker people={people.filter((u) => u.id !== f.assigneeId)} value={watchers} onChange={setWatchers} />
      </Field>
      <Field label="Client (optional)">{investor ? <b>{investor.name}</b> : <InvestorPicker value={inv} onChange={setInv} />}</Field>
      {to === 'ops' && (<>
        <div className="row2">
          <Field label="Amount (₹)"><input type="number" min="0" value={f.amount} onChange={set('amount')} /></Field>
          <Field label="AMC"><input type="text" value={f.amc} onChange={set('amc')} /></Field>
        </div>
        <div className="row2">
          <Field label="Folio"><input type="text" value={f.folio} onChange={set('folio')} /></Field>
          <Field label="Scheme"><input type="text" value={f.scheme} onChange={set('scheme')} /></Field>
        </div>
      </>)}
    </Modal>
  );
}
