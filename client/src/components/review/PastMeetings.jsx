// Earlier review meetings with this RM and whether the actions agreed then got done.
import { Link } from 'react-router-dom';
import { CheckCircle2, Circle, AlertCircle } from 'lucide-react';
import { fdate } from '../../lib/formatters';

const late = (a) => a.status !== 'done' && a.due_at && new Date(a.due_at) < new Date();

export function ActionList({ actions }) {
  if (!actions?.length) return <div className="small muted">No actions were agreed.</div>;
  return (
    <ul className="rv-list">
      {actions.map((a) => (
        <li key={a.id}>
          <span style={{ display: 'flex', gap: 6, alignItems: 'flex-start' }}>
            {a.status === 'done' ? <CheckCircle2 size={16} color="var(--green)" /> : late(a) ? <AlertCircle size={16} color="var(--red)" /> : <Circle size={16} color="var(--ink4)" />}
            <span>{a.title}</span>
          </span>
          <span className={`r small ${late(a) ? 'neg' : 'muted'}`}>{a.status === 'done' ? `done ${fdate(a.completed_at)}` : `due ${fdate(a.due_at)}`}</span>
        </li>))}
    </ul>
  );
}

export default function PastMeetings({ history }) {
  if (!history.length) return <div className="small muted">This is the first review meeting with this RM in Sangam.</div>;
  return history.map((m) => {
    const done = m.actions.filter((a) => a.status === 'done').length;
    return (
      <div className="rv-hist" key={m.id}>
        <div><Link to={`/meetings/${m.id}`}><b>{fdate(m.held_on)}</b></Link> · with {m.held_by_name}{m.rating ? ` · ${'★'.repeat(m.rating)}` : ''}
          <span className="small muted"> · {done}/{m.actions.length} actions done</span></div>
        {m.concerns && <div className="small" style={{ whiteSpace: 'pre-line', margin: '4px 0' }}><b>Concerns then:</b> {m.concerns}</div>}
        <ActionList actions={m.actions} />
      </div>);
  });
}
