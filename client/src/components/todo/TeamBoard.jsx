// Ops team board (ops manager and leadership): each person's load at a glance. Click a person to see their list.
import { api } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { num } from '../../lib/formatters';

export default function TeamBoard({ value, onPick }) {
  const { data } = useApi(() => api.get('/api/tasks/board'), []);
  if (!data?.length) return null;
  return (
    <div className="td-board" role="list">
      {data.map((p) => (
        <button key={p.id} type="button" role="listitem" className={`td-person${value === p.id ? ' on' : ''}`} onClick={() => onPick(value === p.id ? undefined : p.id)}>
          <b>{p.full_name}</b>
          <span className="td-person-n"><em>{num(p.open)}</em> to do{p.overdue > 0 && <i className="late">{num(p.overdue)} overdue</i>}</span>
          <span className="small muted">{num(p.today)} due today · {num(p.waiting)} waiting · {num(p.tickets)} tickets</span>
          <span className="small">{num(p.done_week)} done this week</span>
        </button>))}
    </div>
  );
}
