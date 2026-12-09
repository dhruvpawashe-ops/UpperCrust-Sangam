// Notes, rating, agreed actions and the next date. Agreed actions become tasks on the RM's to-do list.
import { useState } from 'react';
import { Plus, Trash2, Wand2 } from 'lucide-react';
import { Field, Select } from '../ui/bits';
import { Stars } from '../tickets/TicketActions';
import { draftNotes, suggestedActions } from './talkingPoints';

const PRI = [['high', 'High'], ['medium', 'Medium'], ['low', 'Low'], ['critical', 'Critical']];
const blank = () => ({ title: '', dueOn: new Date(Date.now() + 14 * 86400e3).toISOString().slice(0, 10), priority: 'medium' });

export default function MeetingForm({ pack, value, onChange }) {
  const [picked, setPicked] = useState(new Set());
  const v = value;
  const set = (patch) => onChange({ ...v, ...patch });
  const ideas = pack ? suggestedActions(pack) : [];
  const setAct = (i, patch) => set({ actions: v.actions.map((a, k) => (k === i ? { ...a, ...patch } : a)) });
  const addIdea = (a, i) => { if (picked.has(i)) return; setPicked(new Set([...picked, i])); set({ actions: [...v.actions, a] }); };
  return (
    <>
      <div className="g2">
        <Field label="Strengths to recognise">
          <textarea rows={5} value={v.strengths} onChange={(e) => set({ strengths: e.target.value })} placeholder="What went well" />
        </Field>
        <Field label="Concerns to work on">
          <textarea rows={5} value={v.concerns} onChange={(e) => set({ concerns: e.target.value })} placeholder="What needs to change" />
        </Field>
      </div>
      {pack && <button className="btn btn-soft btn-sm no-print" style={{ marginBottom: 12 }} onClick={() => set(draftNotes(pack))}><Wand2 />Fill from the numbers</button>}
      <Field label="Discussion notes"><textarea rows={5} value={v.notes} onChange={(e) => set({ notes: e.target.value })} placeholder="What was discussed, what the RM said, support they asked for" /></Field>
      <div className="g2">
        <Field label="Overall rating for the period"><Stars value={v.rating || 0} onChange={(r) => set({ rating: r })} /></Field>
        <Field label="Next review meeting"><input type="date" value={v.nextMeeting || ''} onChange={(e) => set({ nextMeeting: e.target.value || null })} /></Field>
      </div>

      <div className="flbl" style={{ marginTop: 8 }}>Agreed actions — each becomes a task for the RM</div>
      {v.actions.map((a, i) => (
        <div className="rv-act" key={i}>
          <input value={a.title} onChange={(e) => setAct(i, { title: e.target.value })} placeholder="What will be done" maxLength={200} />
          <input type="date" value={a.dueOn} onChange={(e) => setAct(i, { dueOn: e.target.value })} />
          <Select value={a.priority} onChange={(p) => setAct(i, { priority: p || 'medium' })} options={PRI} />
          <button className="btn btn-ghost btn-sm" title="Remove" onClick={() => set({ actions: v.actions.filter((_, k) => k !== i) })}><Trash2 /></button>
        </div>))}
      <button className="btn btn-sm no-print" onClick={() => set({ actions: [...v.actions, blank()] })}><Plus />Add an action</button>
      {ideas.length > 0 && <div className="no-print" style={{ marginTop: 12 }}>
        <div className="small muted" style={{ marginBottom: 6 }}>Suggested from the numbers — click to add</div>
        <div className="chips">{ideas.map((a, i) => (
          <span key={i} className={`tag click ${picked.has(i) ? 'want' : ''}`} onClick={() => addIdea(a, i)}>{picked.has(i) ? '✓ ' : '+ '}{a.title}</span>))}</div>
      </div>}
    </>
  );
}
