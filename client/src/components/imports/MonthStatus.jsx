// This month's checklist: one card per report, showing when it was last loaded. Click a card to open its tab.
import { CheckCircle2, Circle } from 'lucide-react';
import { fdate } from '../../lib/formatters';
import { REPORTS } from './reports';

export default function MonthStatus({ last, value, onPick }) {
  const month = new Date().toISOString().slice(0, 7);
  return (
    <div className="upl-steps">
      {REPORTS.map((r) => {
        const d = last[r.key];
        const done = d && d.slice(0, 7) === month;
        const Icon = r.icon;
        return (
          <button key={r.key} className={`upl-step${value === r.key ? ' on' : ''}`} onClick={() => onPick(r.key)}>
            <span className="upl-n">{r.step}</span>
            <span className="upl-t"><Icon />{r.label}</span>
            <span className={`upl-s ${done ? 'pos' : 'muted'}`}>
              {done ? <CheckCircle2 /> : <Circle />}{d ? `Last loaded ${fdate(d)}` : 'Not loaded yet'}
            </span>
          </button>);
      })}
    </div>
  );
}
