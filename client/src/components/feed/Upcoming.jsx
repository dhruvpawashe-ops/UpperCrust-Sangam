// "Coming up": firm events and client meetings in the next two weeks, soonest first.
import { CalendarDays, Handshake } from 'lucide-react';
import { dayBox, isToday } from './bits';

export default function Upcoming({ rows, onOpen }) {
  return (
    <div className="fd-card fd-up">
      <div className="fd-up-h">Coming up</div>
      {!rows.length ? <div className="small muted">Nothing planned in the next two weeks. Post an event to get people together.</div>
        : rows.map((e) => {
          const d = dayBox(e.starts_at);
          const Icon = e.kind === 'event' ? CalendarDays : Handshake;
          return (
            <button type="button" key={e.id} className="fd-up-i" onClick={() => onOpen(e.id)}>
              <span className={`fd-date sm${isToday(e.starts_at) ? ' today' : ''}`}><span>{isToday(e.starts_at) ? 'Today' : d.mon}</span><b>{isToday(e.starts_at) ? d.time.replace(/\s?[ap]m/i, '') : d.day}</b></span>
              <span className="fd-up-b"><span className="fd-up-t"><Icon />{e.title}</span>
                <span className="small muted">{d.time}{e.going ? ` · ${e.going} going` : ''}{e.my_rsvp === 'going' ? ' · you’re in' : ''}</span></span>
            </button>);
        })}
    </div>
  );
}
