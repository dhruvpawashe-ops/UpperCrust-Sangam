// Close an action with a short reason. Alerts offer one-tap reasons (e.g. "the client paid it separately").
import { useState } from 'react';
import toast from 'react-hot-toast';
import { api } from '../../lib/api';
import { Modal } from '../ui/Overlay';
import { Field } from '../ui/bits';
import { quickReasons, words } from './actionWords';

export default function CloseAction({ opp, status, onClose, onSaved }) {
  const [reason, setReason] = useState('');
  const w = words(opp, status);
  const picks = quickReasons(opp, status);
  const save = async () => {
    if (status !== 'in_progress' && reason.trim().length < 3) return toast.error('Add a short reason');
    try {
      await api.patch(`/api/opportunities/${opp.id}`, { status, reason: reason.trim() || undefined });
      toast.success(w.toast);
      onSaved?.(); onClose();
    } catch (e) { toast.error(e.message); }
  };
  return (
    <Modal title={`${w.title} · ${opp.investor}`} onClose={onClose}
      footer={<><button className="btn btn-ghost" onClick={onClose}>Cancel</button><button className={`btn ${status === 'lost' ? 'btn-red' : 'btn-gold'}`} onClick={save}>{w.title}</button></>}>
      <div className="notice">{opp.title}</div>
      {picks.length > 0 && (
        <div className="chips" style={{ marginBottom: 10 }}>
          {picks.map((p) => <button key={p} type="button" className={`tag${reason === p ? ' want' : ''}`} onClick={() => setReason(p)}>{p}</button>)}
        </div>)}
      <Field label={w.ask} hint={w.hint}>
        <textarea value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} autoFocus={!picks.length} />
      </Field>
    </Modal>
  );
}
