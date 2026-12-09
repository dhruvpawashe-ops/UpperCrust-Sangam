// Follow-through: tasks, suggested actions, tickets and leads, and how monthly targets went.
import { Progress } from '../ui/bits';
import { fc, num } from '../../lib/formatters';

const MONEY = ['net_sales', 'lumpsum', 'sip_gross', 'aum_growth'];
const monthName = (m) => new Date(`${m}T00:00:00`).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });

export default function Workload({ pack }) {
  const w = pack.work;
  const boxes = [
    ['Tasks', [['Open', w.tasks.open], ['Overdue', w.tasks.overdue, 'neg'], ['Done in period', w.tasks.done, 'pos']]],
    ['Suggested actions', [['Open', w.actions.open], ['Won in period', w.actions.won, 'pos'], ['Lost or dismissed', w.actions.lost], ['Expired unworked', w.actions.expired, w.actions.expired ? 'neg' : '']]],
    ['Tickets', [['Raised in period', w.tickets.raised], ['Waiting on them', w.tickets.waiting_on_them], ['Overdue', w.tickets.overdue, 'neg']]],
    ['Leads', [['Added in period', w.leads.created], ['Won in period', w.leads.won, 'pos'], ['Open', w.leads.open]]],
  ];
  return (
    <>
      <div className="g4" style={{ marginBottom: 16 }}>
        {boxes.map(([t, items]) => (
          <div className="panel" key={t} style={{ marginBottom: 0 }}>
            <div className="panel-t">{t}</div>
            <ul className="rv-list">{items.map(([l, v, tone]) => <li key={l}><span>{l}</span><b className={v ? tone : ''}>{num(v)}</b></li>)}</ul>
          </div>))}
      </div>
      {pack.targets.length > 0 ? (
        <div className="panel">
          <div className="panel-t">Targets in the period</div>
          <ul className="rv-list">
            {pack.targets.flatMap((t) => t.row.metrics.filter((m) => m.target !== null).map((m) => {
              const f = MONEY.includes(m.metric) ? fc : num;
              return (
                <li key={`${t.month}-${m.metric}`}>
                  <div style={{ flex: 1 }}><div>{monthName(t.month)} · {t.labels[m.metric]}</div><Progress value={m.pct ?? 0} /></div>
                  <div className="r"><b>{f(m.actual)}</b> of {f(m.target)}</div>
                </li>);
            }))}
          </ul>
        </div>) : <div className="small muted">No targets were set for these months.</div>}
    </>
  );
}
