// One task in the list: tick it off, or open it for progress and notes.
import { Clock, Hourglass, ListChecks, MessageSquare, Repeat, Ticket, User } from 'lucide-react';
import { dayLabel } from './when';

export default function TodoRow({ t, team, onOpen, onDone }) {
  const closed = ['done', 'cancelled'].includes(t.status);
  return (
    <li className={`td-row${t.overdue ? ' late' : ''}${closed ? ' closed' : ''}`}>
      <button type="button" className={`td-check${t.status === 'done' ? ' on' : ''}`} disabled={closed}
        aria-label={closed ? 'Done' : `Mark “${t.title}” done`} onClick={() => onDone(t)} />
      <button type="button" className="td-main" onClick={() => onOpen(t)}>
        <span className="td-title">{t.priority === 'high' || t.priority === 'critical' ? <span className="td-urg">Urgent</span> : null}{t.title}</span>
        <span className="td-meta">
          {team && <b>{t.assignee}</b>}
          {t.given_by_label ? <span>From {t.given_by_label}</span> : <span>Own task</span>}
          {t.given_on && <span>given {dayLabel(`${t.given_on}T12:00:00+05:30`)}</span>}
          {t.investor && <span><User />{t.investor}</span>}
          {t.ticket_number && <span><Ticket />{t.ticket_number}</span>}
          {t.steps_total > 0 && <span className={t.steps_done === t.steps_total ? 'td-ok' : ''}><ListChecks />{t.steps_done}/{t.steps_total} steps</span>}
          {t.repeat && <span title={`Repeats ${t.repeat}`}><Repeat />{t.repeat === 'daily' ? 'Daily' : t.repeat === 'weekly' ? 'Weekly' : 'Monthly'}</span>}
          {t.waiting_on && <span className="td-wait"><Hourglass />Waiting on {t.waiting_on}</span>}
          {t.notes > 0 && <span className="td-notes"><MessageSquare />{t.notes}</span>}
        </span>
        {!closed && t.progress > 0 && <span className="td-bar" aria-label={`${t.progress}% done`}><i style={{ width: `${t.progress}%` }} /></span>}
      </button>
      <span className={`td-due${t.overdue ? ' late' : ''}`}>
        {closed ? `Done ${dayLabel(t.completed_at)}` : <><Clock />{t.overdue ? `Was due ${dayLabel(t.due_at)}` : `Due ${dayLabel(t.due_at)}`}</>}
        {!closed && t.progress > 0 && <small>{t.progress}%</small>}
      </span>
    </li>
  );
}
