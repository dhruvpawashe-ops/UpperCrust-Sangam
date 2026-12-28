// The buttons that move a ticket on. Whoever raised it can always withdraw it or close it as sorted;
// the person working on it moves it through the stages; once resolved, the raiser closes it with a rating.
import { useState } from 'react';
import toast from 'react-hot-toast';
import { Star } from 'lucide-react';
import { api } from '../../lib/api';
import { label } from '../../lib/formatters';
import { TICKET_FLOW } from '../../lib/labels';

const WORK = { in_progress: 'Start work', pending_client: 'Waiting on client', pending_rm: 'Waiting on RM', pending_amc: 'Waiting on someone else', resolved: 'Mark resolved' };
const ASK_RM = 'Say what you need from the RM, e.g. signed form, cancelled cheque, client’s confirmation';

export function Stars({ value, onChange, size = 22 }) {
  return (
    <div className="stars" role="radiogroup" aria-label="Rating">
      {[1, 2, 3, 4, 5].map((n) => (
        <button key={n} type="button" role="radio" aria-checked={value === n} aria-label={`${n} star${n > 1 ? 's' : ''}`}
          className={n <= value ? 'on' : ''} onClick={() => onChange?.(n)} disabled={!onChange}><Star size={size} /></button>))}
    </div>
  );
}

export default function TicketActions({ t, can, onDone }) {
  const [note, setNote] = useState('');
  const [rating, setRating] = useState(0);
  const [busy, setBusy] = useState(false);
  const go = async (status, extra = {}) => {
    if (status === 'resolved' && note.trim().length < 3) return toast.error('Add a resolution note so the raiser knows what was done');
    if (status === 'in_progress' && t.status === 'resolved' && note.trim().length < 3) return toast.error('Say why you are reopening it');
    if (status === 'pending_rm' && note.trim().length < 3) return toast.error(ASK_RM);
    setBusy(true);
    try {
      await api.post(`/api/tickets/${t.id}/transition`, { status, note: note.trim() || undefined, ...extra });
      setNote(''); setRating(0);
      toast.success(status === 'cancelled' ? 'Ticket withdrawn' : status === 'closed' ? 'Ticket closed' : status === 'pending_rm' ? 'The RM has been asked' : `Moved to ${WORK[status] || label(status)}`);
      onDone();
    } catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };
  const workSteps = can.work ? (TICKET_FLOW[t.status] || []).filter((s) => WORK[s] && s !== t.status && t.status !== 'resolved') : [];

  if (can.confirm) {
    return (
      <div className="tk-act">
        <div className="tk-act-t">Is this sorted?</div>
        <div className="small muted">Close it if you're happy, or reopen it with a reason.</div>
        <Stars value={rating} onChange={setRating} />
        <textarea placeholder={rating ? 'Anything to add about how it was handled? (optional)' : 'Note — needed to reopen, optional to close'} value={note} onChange={(e) => setNote(e.target.value)} />
        <div className="btn-row">
          <button className="btn btn-green btn-sm" disabled={busy} onClick={() => go('closed', rating ? { rating } : {})}>Close ticket</button>
          <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => go('in_progress')}>Reopen</button>
        </div>
      </div>
    );
  }
  if (!workSteps.length && !can.own) return null;
  return (
    <div className="tk-act">
      {t.status === 'pending_rm' && <div className="notice">Waiting on the RM. When they reply on this ticket, it comes back to you by itself.</div>}
      <textarea placeholder={workSteps.includes('pending_rm') ? 'Note: needed to resolve or to ask the RM, optional otherwise' : workSteps.includes('resolved') ? 'Note: needed to resolve, optional otherwise' : 'Note (optional)'} value={note} onChange={(e) => setNote(e.target.value)} />
      <div className="btn-row">
        {workSteps.map((s) => (
          <button key={s} className={`btn btn-sm ${s === 'resolved' ? 'btn-green' : 'btn-gold'}`} disabled={busy} onClick={() => go(s)}>{WORK[s]}</button>))}
        {can.own && <>
          <span className="grow" />
          <button className="btn btn-sm btn-ghost" disabled={busy} onClick={() => go('closed')} title="Close it now — the issue is sorted">Close — it's sorted</button>
          <button className="btn btn-sm btn-ghost neg" disabled={busy} onClick={() => go('cancelled')} title="Withdraw — no longer needed">Withdraw</button>
        </>}
      </div>
    </div>
  );
}
