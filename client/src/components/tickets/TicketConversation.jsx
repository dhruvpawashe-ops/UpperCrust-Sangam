// The ticket chat: everyone on the ticket talks here, shares files and tags colleagues in. It refreshes by itself.
import { useEffect, useLayoutEffect, useRef } from 'react';
import { MessagesSquare } from 'lucide-react';
import { Avatar } from '../feed/bits';
import Composer from './chat/Composer';
import FileBubble from './chat/FileBubble';

const DAY = (d) => new Date(d).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
const dayTitle = (d) => {
  const k = DAY(d); const now = Date.now();
  if (k === DAY(now)) return 'Today';
  if (k === DAY(now - 86400e3)) return 'Yesterday';
  return new Date(d).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short' });
};
const time = (d) => new Date(d).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit' });

export default function TicketConversation({ t, comments, people, userId, canInternal, onPosted }) {
  const scroller = useRef(null);
  const seen = useRef(0);
  // Jump to the newest message on open, and when a new one arrives (unless you scrolled up to read).
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const near = el.scrollHeight - el.scrollTop - el.clientHeight < 140;
    const mine = comments.length && comments[comments.length - 1].author_id === userId;
    if (seen.current === 0 || near || mine) el.scrollTop = el.scrollHeight;
    seen.current = comments.length;
  }, [comments, userId]);
  useEffect(() => () => { seen.current = 0; }, [t.id]);

  return (
    <section className="panel ch">
      <div className="ch-hd"><MessagesSquare /><span>Chat</span>{comments.length > 0 && <small>{comments.length} message{comments.length === 1 ? '' : 's'}</small>}</div>
      <div className="ch-scroll" ref={scroller} aria-live="polite">
        {comments.length === 0 && <div className="ch-empty">No messages yet. Ask a question, share an update or attach a document. Everyone on this ticket will see it.</div>}
        {comments.map((m, i) => {
          const prev = comments[i - 1];
          const newDay = !prev || DAY(prev.created_at) !== DAY(m.created_at);
          const cont = !newDay && prev.author_id === m.author_id && prev.is_internal === m.is_internal
            && new Date(m.created_at) - new Date(prev.created_at) < 5 * 60e3;
          const mine = m.author_id === userId;
          return (
            <div key={m.id}>
              {newDay && <div className="ch-day"><span>{dayTitle(m.created_at)}</span></div>}
              <div className={`ch-msg${mine ? ' mine' : ''}${cont ? ' cont' : ''}${m.is_internal ? ' internal' : ''}`}>
                {!mine && (cont ? <span className="ch-av-sp" /> : <Avatar name={m.author} size={30} />)}
                <div className="ch-col">
                  {!cont && <div className="ch-who">{mine ? 'You' : m.author}{m.is_internal && <em>Ops only</em>}</div>}
                  <div className="ch-bub">
                    {m.file_id && <FileBubble ticketId={t.id} m={m} />}
                    {m.body && <div className="ch-txt">{m.body}</div>}
                    {!m.file_id && !m.body && <div className="ch-txt muted">File removed</div>}
                    <span className="ch-time">{time(m.created_at)}</span>
                  </div>
                </div>
              </div>
            </div>);
        })}
      </div>
      <Composer ticketId={t.id} people={people} canInternal={canInternal} onSent={onPosted} />
    </section>
  );
}
