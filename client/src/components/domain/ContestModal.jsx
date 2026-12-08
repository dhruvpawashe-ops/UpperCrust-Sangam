import { useState } from 'react';
import toast from 'react-hot-toast';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { todayIST } from '../../lib/formatters';
import { Modal } from '../ui/Overlay';
import { Field, Select } from '../ui/bits';

const monthEnd = () => { const d = new Date(`${todayIST()}T00:00:00Z`); return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).toISOString().slice(0, 10); };

export default function ContestModal({ metrics, onClose, onSaved }) {
  const { salesPeople } = useAuth();
  const [f, setF] = useState({ title: '', description: '', metric: metrics[0]?.code, startDate: todayIST(), endDate: monthEnd(), targetValue: '', prize: '' });
  const [who, setWho] = useState(salesPeople.map((u) => u.id));
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e?.target ? e.target.value : e }));
  const m = metrics.find((x) => x.code === f.metric);
  const save = async () => {
    if (f.title.trim().length < 3) return toast.error('Give the contest a name');
    if (!who.length) return toast.error('Pick at least one participant');
    try {
      const c = await api.post('/api/contests', { title: f.title.trim(), description: f.description || undefined, metric: f.metric, startDate: f.startDate, endDate: f.endDate,
        targetValue: f.targetValue ? Number(f.targetValue) : undefined, prize: f.prize || undefined, participantIds: who });
      toast.success('Contest launched — RMs are notified'); onSaved(c); onClose();
    } catch (e) { toast.error(e.message); }
  };
  return (
    <Modal title="Launch a contest" onClose={onClose} wide
      footer={<><button className="btn btn-ghost" onClick={onClose}>Cancel</button><button className="btn btn-gold" onClick={save}>Launch contest</button></>}>
      <Field label="Name"><input type="text" value={f.title} onChange={set('title')} placeholder="e.g. December SIP sprint" autoFocus /></Field>
      <div className="g3">
        <Field label="Measured on"><Select value={f.metric} onChange={set('metric')} options={metrics.map((x) => [x.code, x.label])} /></Field>
        <Field label="Starts"><input type="date" value={f.startDate} onChange={set('startDate')} /></Field>
        <Field label="Ends"><input type="date" value={f.endDate} onChange={set('endDate')} /></Field>
        <Field label={`Target per RM${m?.money ? ' (₹)' : ''}`} hint="Optional — shows a progress bar"><input type="number" min="0" value={f.targetValue} onChange={set('targetValue')} /></Field>
        <Field label="Prize"><input type="text" value={f.prize} onChange={set('prize')} placeholder="Optional" /></Field>
      </div>
      <Field label="Rules / description"><textarea value={f.description} onChange={set('description')} /></Field>
      <Field label={`Participants · ${who.length}`} hint={<span className="link" onClick={() => setWho(who.length ? [] : salesPeople.map((u) => u.id))}>{who.length ? 'Clear all' : 'Select all'}</span>}>
        <div className="chips">{salesPeople.map((u) => (
          <label key={u.id} className="chip"><input type="checkbox" checked={who.includes(u.id)} onChange={() => setWho((w) => (w.includes(u.id) ? w.filter((x) => x !== u.id) : [...w, u.id]))} /><span>{u.full_name}</span></label>))}</div>
      </Field>
      {m && ['sip_gross', 'sips_started', 'lumpsum', 'net_sales', 'new_accounts', 'aum_growth'].includes(m.code) && <div className="notice">This measure comes from NJ reports — it updates each time a report is uploaded during the contest.</div>}
    </Modal>
  );
}
