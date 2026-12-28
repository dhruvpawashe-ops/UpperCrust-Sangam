// Note down a task the moment someone asks for it: what, who asked, and by when. Details can come later.
import { useState } from 'react';
import toast from 'react-hot-toast';
import { api } from '../../lib/api';
import GivenBy from './GivenBy';
import { choices, at6pm } from './when';

const blank = () => ({ title: '', given: { id: null, name: null }, due: 'today', day: '', urgent: false, repeat: '' });
const REPEATS = [['', 'Once'], ['daily', 'Every day'], ['weekly', 'Every week'], ['monthly', 'Every month']];

export default function QuickAdd({ onAdded }) {
  const [f, setF] = useState(blank);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const opts = choices();
  const day = f.due === 'pick' ? f.day : opts.find(([k]) => k === f.due)[2];
  const add = async (e) => {
    e.preventDefault();
    if (f.title.trim().length < 2) return toast.error('Write what needs doing');
    if (!day) return toast.error('Pick a due date');
    if (f.given.name !== null && !f.given.name.trim()) return toast.error('Write who gave you this task, or pick someone');
    setBusy(true);
    try {
      await api.post('/api/tasks', { title: f.title.trim(), dueAt: at6pm(day), priority: f.urgent ? 'high' : 'medium',
        givenBy: f.given.id || undefined, givenByName: f.given.name?.trim() || undefined, repeat: f.repeat || undefined });
      toast.success('Added to your to-do');
      setF(blank()); setOpen(false); onAdded();
    } catch (err) { toast.error(err.message); } finally { setBusy(false); }
  };
  return (
    <form className={`td-add${open ? ' open' : ''}`} onSubmit={add}>
      <input className="td-add-t" type="text" value={f.title} maxLength={200} placeholder="What do you need to do?" aria-label="New task"
        onFocus={() => setOpen(true)} onChange={(e) => setF({ ...f, title: e.target.value })} />
      {open && (
        <div className="td-add-row">
          <label className="td-add-f"><span>Given by</span><GivenBy value={f.given} onChange={(given) => setF({ ...f, given })} /></label>
          <div className="td-add-f"><span>Due</span>
            <div className="td-chips" role="radiogroup" aria-label="Due">
              {opts.map(([k, l]) => <button key={k} type="button" role="radio" aria-checked={f.due === k} className={f.due === k ? 'on' : ''} onClick={() => setF({ ...f, due: k })}>{l}</button>)}
              <button type="button" role="radio" aria-checked={f.due === 'pick'} className={f.due === 'pick' ? 'on' : ''} onClick={() => setF({ ...f, due: 'pick' })}>Pick a date</button>
              {f.due === 'pick' && <input type="date" value={f.day} min={opts[0][2]} onChange={(e) => setF({ ...f, day: e.target.value })} aria-label="Due date" />}
            </div>
          </div>
          <label className="td-add-f"><span>Repeats</span>
            <select value={f.repeat} onChange={(e) => setF({ ...f, repeat: e.target.value })}>{REPEATS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <label className="td-urgent"><input type="checkbox" checked={f.urgent} onChange={(e) => setF({ ...f, urgent: e.target.checked })} /> Urgent</label>
          <div className="td-add-go">
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setF(blank()); setOpen(false); }}>Cancel</button>
            <button type="submit" className="btn btn-gold btn-sm" disabled={busy}>Add task</button>
          </div>
        </div>)}
    </form>
  );
}
