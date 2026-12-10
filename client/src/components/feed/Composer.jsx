// Write a post: news, a win, a firm event (everyone is invited and can RSVP) or a client meeting others can join.
import { useState } from 'react';
import toast from 'react-hot-toast';
import { CalendarPlus, Handshake, MessageSquareText, Trophy } from 'lucide-react';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { fromLocalInput, toLocalInput } from '../../lib/formatters';
import { Avatar } from './bits';

const KINDS = [
  ['post', MessageSquareText, 'Post', 'Share news, a thought or an update with the team…'],
  ['win', Trophy, 'Win', 'What did you or a teammate achieve? Big SIP, new family, a happy client…'],
  ['event', CalendarPlus, 'Event', 'Anything people should know before they come (optional)'],
  ['client_meeting', Handshake, 'Client meeting', 'What it is about and who could help (optional)'],
];
const nextHour = () => { const d = new Date(Date.now() + 3600e3); d.setMinutes(0, 0, 0); return toLocalInput(d); };

export default function Composer({ onPosted }) {
  const { user } = useAuth();
  const [kind, setKind] = useState('post');
  const [f, setF] = useState({ body: '', title: '', startsAt: nextHour(), place: '', clientName: '' });
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const timed = kind === 'event' || kind === 'client_meeting';
  const ready = timed ? f.title.trim().length > 1 && f.startsAt : f.body.trim().length > 0;

  const post = async () => {
    if (!ready) return toast.error(timed ? 'Add a title and a time' : 'Write something first');
    setBusy(true);
    try {
      const body = timed
        ? { kind, title: f.title.trim(), startsAt: fromLocalInput(f.startsAt), place: f.place.trim() || undefined, body: f.body.trim() || undefined,
          ...(kind === 'client_meeting' ? { clientName: f.clientName.trim() || undefined } : {}) }
        : { kind, body: f.body.trim() };
      await api.post('/api/feed', body);
      toast.success(kind === 'event' ? 'Event posted — everyone has been told' : 'Posted');
      setF({ body: '', title: '', startsAt: nextHour(), place: '', clientName: '' });
      onPosted();
    } catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };
  const hint = KINDS.find((k) => k[0] === kind)[3];

  return (
    <div className="fd-card fd-compose">
      <div className="fd-kinds" role="tablist">
        {KINDS.map(([k, Icon, l]) => (
          <button key={k} type="button" role="tab" aria-selected={kind === k} className={`fd-kind k-${k}${kind === k ? ' on' : ''}`} onClick={() => setKind(k)}><Icon />{l}</button>))}
      </div>
      <div className="fd-compose-row">
        <Avatar name={user.fullName} />
        <div className="fd-compose-fields">
          {timed && (
            <div className="fd-ev-fields">
              <input className="fd-title-in" value={f.title} onChange={set('title')} maxLength={140}
                placeholder={kind === 'event' ? 'What is it? e.g. Monthly team meeting' : 'e.g. SIP review with a new family'} />
              <div className="fd-ev-row">
                <input type="datetime-local" value={f.startsAt} onChange={set('startsAt')} aria-label="When" />
                <input value={f.place} onChange={set('place')} maxLength={140} placeholder="Where (office, Zoom, client's home)" />
                {kind === 'client_meeting' && <input value={f.clientName} onChange={set('clientName')} maxLength={140} placeholder="Client or family name" />}
              </div>
            </div>)}
          <textarea rows={timed ? 2 : 3} value={f.body} onChange={set('body')} maxLength={3000} placeholder={hint} />
          <div className="fd-compose-ft">
            <span className="small muted">{kind === 'event' ? 'Everyone gets an alert and can say if they’re coming.' : kind === 'client_meeting' ? 'Anyone free can tap “I can join” — you’ll get an alert.' : 'Seen by the whole firm.'}</span>
            <button className="btn btn-gold btn-sm" disabled={busy} onClick={post}>{busy ? 'Posting…' : 'Post'}</button>
          </div>
        </div>
      </div>
    </div>
  );
}
