import { useState } from 'react';
import toast from 'react-hot-toast';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { fromLocalInput, toLocalInput } from '../../lib/formatters';
import { Modal } from '../ui/Overlay';
import { Field, Select } from '../ui/bits';

export default function TaskModal({ investor, onClose, onSaved }) {
  const { user, directory, isManager } = useAuth();
  const people = isManager() ? directory : directory.filter((u) => u.id === user.id);
  // Due tomorrow at 6 pm unless changed — one less field to fill.
  const tomorrow = () => { const d = new Date(Date.now() + 86400e3); return `${toLocalInput(d).slice(0, 10)}T18:00`; };
  const [f, setF] = useState({ title: '', description: '', dueAt: tomorrow(), priority: 'medium', assignedTo: user.id });
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target ? e.target.value : e }));
  const save = async () => {
    if (!f.title.trim() || !f.dueAt) return toast.error('Add a title and a due date');
    try {
      await api.post('/api/tasks', { ...f, title: f.title.trim(), description: f.description || undefined, dueAt: fromLocalInput(f.dueAt), investorId: investor?.id });
      toast.success('Task created'); onSaved?.(); onClose();
    } catch (e) { toast.error(e.message); }
  };
  return (
    <Modal title={investor ? `New task · ${investor.name}` : 'New task'} onClose={onClose}
      footer={<><button className="btn btn-ghost" onClick={onClose}>Cancel</button><button className="btn btn-gold" onClick={save}>Create task</button></>}>
      <Field label="Task"><input type="text" value={f.title} onChange={set('title')} maxLength={200} autoFocus /></Field>
      <Field label="Details"><textarea value={f.description} onChange={set('description')} /></Field>
      <div className="row2">
        <Field label="Due"><input type="datetime-local" value={f.dueAt} onChange={set('dueAt')} /></Field>
        <Field label="Priority"><Select value={f.priority} onChange={set('priority')} options={['low', 'medium', 'high', 'critical']} /></Field>
      </div>
      <Field label="Assign to"><Select value={f.assignedTo} onChange={set('assignedTo')} options={people.map((u) => [u.id, u.full_name])} /></Field>
    </Modal>
  );
}
