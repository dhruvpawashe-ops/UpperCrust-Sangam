import { useState } from 'react';
import toast from 'react-hot-toast';
import { api } from '../../lib/api';
import { Modal } from '../ui/Overlay';
import { Field } from '../ui/bits';

const TITLE = { converted: 'Mark as converted', lost: 'Mark as lost', dismissed: 'Dismiss action', in_progress: 'Start working' };

export default function CloseAction({ opp, status, onClose, onSaved }) {
  const [reason, setReason] = useState('');
  const save = async () => {
    if (status !== 'in_progress' && reason.trim().length < 3) return toast.error('Add a short reason');
    try {
      await api.patch(`/api/opportunities/${opp.id}`, { status, reason: reason.trim() || undefined });
      toast.success(status === 'converted' ? 'Marked converted — the next NJ report will verify it' : 'Updated');
      onSaved?.(); onClose();
    } catch (e) { toast.error(e.message); }
  };
  return (
    <Modal title={`${TITLE[status]} · ${opp.investor}`} onClose={onClose}
      footer={<><button className="btn btn-ghost" onClick={onClose}>Cancel</button><button className={`btn ${status === 'lost' ? 'btn-red' : 'btn-gold'}`} onClick={save}>{TITLE[status]}</button></>}>
      <div className="notice">{opp.title}</div>
      <Field label={status === 'converted' ? 'What did the client do?' : 'Reason'} hint={status === 'converted' ? 'Sangam checks the next NJ report and confirms the conversion automatically.' : undefined}>
        <textarea value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} autoFocus />
      </Field>
    </Modal>
  );
}
