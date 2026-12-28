// Raise a ticket: to the operations team (auto-assigned) or straight to a named colleague.
// prefill = { category: code, subject, description, amount, scheme, priority } lets other pages (e.g. a SIP bounce) start it.
import { useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { Paperclip, X } from 'lucide-react';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { roleName } from '../../lib/formatters';
import { Modal } from '../ui/Overlay';
import { Field, Seg, Select } from '../ui/bits';
import InvestorPicker from './InvestorPicker';
import PeoplePicker from './PeoplePicker';
import { ACCEPT, size, tooBig } from '../tickets/chat/files';

const MAX_AT_START = 5;
const OPS_ROLES = ['ops_executive', 'ops_manager'];

export default function TicketModal({ investor, prefill, onClose, onSaved }) {
  const { user, directory } = useAuth();
  const [to, setTo] = useState('ops');
  const [cats, setCats] = useState([]);
  const [handlers, setHandlers] = useState({});
  const [inv, setInv] = useState(investor || null);
  const [f, setF] = useState({ categoryId: '', assigneeId: '', priority: prefill?.priority || '', subject: prefill?.subject || '',
    description: prefill?.description || '', amount: prefill?.amount ?? '', amc: '', folio: '', scheme: prefill?.scheme || '' });
  const [watchers, setWatchers] = useState([]);
  const [files, setFiles] = useState([]);
  const [busy, setBusy] = useState(false);
  const pick = useRef(null);
  const addFiles = (e) => {
    const chosen = [...(e.target.files || [])]; e.target.value = '';
    const big = chosen.filter(tooBig);
    if (big.length) toast.error(`${big.map((f) => f.name).join(', ')}: files can be up to 5 MB`);
    setFiles((x) => [...x, ...chosen.filter((f) => !tooBig(f))].slice(0, MAX_AT_START));
  };
  useEffect(() => {
    api.get('/api/tickets/handlers').then(setHandlers).catch(() => {});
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
  const opsTeam = people.filter((u) => OPS_ROLES.includes(u.role));
  // People who handle the chosen type come first, and the default says who will get it.
  const named = (handlers[f.categoryId] || []).filter((h) => opsTeam.some((u) => u.id === h.id));
  const opsChoices = [...named, ...opsTeam.filter((u) => !named.some((h) => h.id === u.id))];
  const anyone = named.length ? `Whoever is free: ${named.map((h) => h.full_name.split(' ')[0]).join(', ')}` : 'Whoever is least busy';
  const save = async () => {
    if (!f.categoryId || f.subject.trim().length < 3) return toast.error('Choose a type and add a subject');
    if (to === 'person' && !f.assigneeId) return toast.error('Choose who this is for');
    setBusy(true);
    try {
      const t = await api.post('/api/tickets', {
        categoryId: Number(f.categoryId), priority: f.priority || undefined, subject: f.subject.trim(), description: f.description || undefined,
        investorId: inv?.id, assigneeId: f.assigneeId || undefined, watcherIds: watchers.length ? watchers : undefined,
        amount: f.amount ? Number(f.amount) : undefined, amc: f.amc || undefined, folio: f.folio || undefined, scheme: f.scheme || undefined,
      });
      // Files go up once the ticket exists; one that fails doesn't undo the ticket.
      const failed = [];
      for (const file of files) {
        const fd = new FormData(); fd.append('file', file);
        try { await api.post(`/api/tickets/${t.id}/files?quiet=1`, fd); } catch { failed.push(file.name); }
      }
      if (failed.length) toast.error(`${t.number} raised, but these files didn’t attach: ${failed.join(', ')}. Add them from the ticket.`);
      else toast.success(`${t.number} raised`);
      onSaved?.(t); onClose();
    } catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };
  return (
    <Modal title="Raise a ticket" onClose={onClose} wide
      footer={<><button className="btn btn-ghost" onClick={onClose}>Cancel</button><button className="btn btn-gold" onClick={save} disabled={busy}>{busy ? 'Raising…' : 'Raise ticket'}</button></>}>
      <Field label="Send to">
        <Seg options={[['ops', 'Operations team'], ['person', 'A colleague']]} value={to} onChange={(v) => { setTo(v); setF((x) => ({ ...x, categoryId: '', assigneeId: '' })); }} />
      </Field>
      <div className="row2">
        {to === 'ops' && opsTeam.length > 1 && <Field label="Who in operations?"><Select value={f.assigneeId} onChange={set('assigneeId')} blank={anyone} options={opsChoices.map((u) => [u.id, named.some((h) => h.id === u.id) ? `${u.full_name} · handles this type` : u.full_name])} /></Field>}
        {to === 'person' && <Field label="Who is it for?"><Select value={f.assigneeId} onChange={set('assigneeId')} blank="Choose a person…" options={people.map((u) => [u.id, `${u.full_name} · ${roleName(u.role)}`])} /></Field>}
        <Field label="Type"><Select value={f.categoryId} onChange={set('categoryId')} blank="Choose…" options={shown.map((c) => [c.id, `${c.name} · ${c.sla_hours}h`])} /></Field>
        <Field label="Priority"><Select value={f.priority} onChange={set('priority')} blank="Normal for this type" options={['low', 'medium', 'high', 'critical']} /></Field>
      </div>
      {cat?.checklist && <div className="notice">Needed: {cat.checklist}</div>}
      <Field label="Subject"><input type="text" value={f.subject} onChange={set('subject')} maxLength={200} placeholder="One line on what you need" /></Field>
      <Field label="Details"><textarea value={f.description} onChange={set('description')} /></Field>
      <Field label="Attachments (optional)" hint={`Forms, cheques, screenshots: photos, PDF, Word or Excel, up to 5 MB each, ${MAX_AT_START} at most here. More can be added in the ticket chat.`}>
        <div className="att-list">
          {files.map((file, i) => (
            <span key={`${file.name}${i}`} className="tag"><Paperclip />{file.name} <small className="muted">{size(file.size)}</small>
              <button type="button" className="tag-x" aria-label={`Remove ${file.name}`} onClick={() => setFiles((x) => x.filter((_, j) => j !== i))}><X /></button></span>))}
          {files.length < MAX_AT_START && <button type="button" className="btn btn-sm btn-ghost" onClick={() => pick.current.click()}><Paperclip />Attach files</button>}
          <input ref={pick} type="file" accept={ACCEPT} multiple hidden onChange={addFiles} />
        </div>
      </Field>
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
