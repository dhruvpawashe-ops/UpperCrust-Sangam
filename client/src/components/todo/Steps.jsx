// Steps inside a task: tick them off as you go; the task's progress follows, and the last tick finishes it.
import { useState } from 'react';
import toast from 'react-hot-toast';
import { X } from 'lucide-react';
import { api } from '../../lib/api';

export default function Steps({ t, onChanged }) {
  const [text, setText] = useState('');
  const closed = ['done', 'cancelled'].includes(t.status);
  const call = async (fn, ok) => { try { const r = await fn(); if (ok) toast.success(typeof ok === 'function' ? ok(r) : ok); onChanged(); } catch (e) { toast.error(e.message); } };
  const add = (e) => {
    e.preventDefault();
    // One step per line, so a checklist can be pasted in one go.
    const titles = text.split('\n').map((x) => x.trim()).filter(Boolean);
    if (!titles.length) return;
    call(() => api.post(`/api/tasks/${t.id}/steps`, { titles }), titles.length > 1 ? `${titles.length} steps added` : null).then(() => setText(''));
  };
  const tick = (s) => call(() => api.patch(`/api/tasks/${t.id}/steps/${s.id}`, { done: !s.done_at }),
    (r) => (r?.status === 'done' && t.status !== 'done' ? 'Every step done. Task finished ✓' : null));
  const remove = (s) => window.confirm(`Remove the step “${s.title}”?`) && call(() => api.del(`/api/tasks/${t.id}/steps/${s.id}`));
  const done = t.steps.filter((s) => s.done_at).length;
  return (
    <div className="td-sec">
      <div className="td-lbl">Steps{t.steps.length > 0 && <b>{done} of {t.steps.length}</b>}</div>
      {t.steps.length > 0 && (
        <ul className="td-steps">{t.steps.map((s) => (
          <li key={s.id} className={s.done_at ? 'on' : ''}>
            <label><input type="checkbox" checked={!!s.done_at} onChange={() => tick(s)} disabled={t.status === 'cancelled'} /><span>{s.title}</span></label>
            {s.done_at && <small>{s.done_by}</small>}
            {!closed && <button type="button" className="tag-x" aria-label={`Remove ${s.title}`} onClick={() => remove(s)}><X /></button>}
          </li>))}
        </ul>)}
      {!closed && (
        <form className="td-inline" onSubmit={add}>
          <input type="text" value={text} maxLength={2000} onChange={(e) => setText(e.target.value)}
            onPaste={(e) => { const v = e.clipboardData.getData('text'); if (v.includes('\n')) { e.preventDefault(); setText(v); } }}
            placeholder={t.steps.length ? 'Add another step' : 'Break it into steps, e.g. Collect form, Verify KYC, Submit to CAMS'} aria-label="New step" />
          {text.trim() && <button type="submit" className="btn btn-gold btn-sm">Add</button>}
        </form>)}
    </div>
  );
}
