// One post in the feed: author, text, an event or meeting block with RSVPs, reactions and comments.
// Milestones are posted by Sangam itself: they show the person celebrated instead of an author.
import { useState } from 'react';
import toast from 'react-hot-toast';
import { Award, CalendarDays, Handshake, ListTree, MapPin, Pin, Trash2, Trophy } from 'lucide-react';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { ago, roleName } from '../../lib/formatters';
import { Avatar, dayBox, Faces, isToday } from './bits';
import MilestoneDetails from './MilestoneDetails';

const REACTIONS = [['like', '👍'], ['clap', '👏'], ['celebrate', '🎉'], ['heart', '❤️']];
const MODS = ['admin', 'head', 'management'];

function Rsvp({ p, onChange }) {
  const meeting = p.kind === 'client_meeting';
  const mine = p.author_id === useAuth().user.id;
  const going = p.rsvps.filter((r) => r.answer === 'going');
  const maybe = p.rsvps.filter((r) => r.answer === 'maybe');
  const answer = async (a) => { try { await api.post(`/api/feed/${p.id}/rsvp`, { answer: a }); onChange(); } catch (e) { toast.error(e.message); } };
  const past = new Date(p.starts_at) < Date.now() - 3 * 3600e3;
  const btns = meeting ? [['going', 'I can join'], ['no', 'Not this time']] : [['going', 'Going'], ['maybe', 'Maybe'], ['no', 'Can’t go']];
  return (
    <div className="fd-rsvp">
      {!(meeting && mine) && !past && (
        <div className="fd-rsvp-btns">{btns.map(([a, l]) => <button key={a} type="button" className={`fd-rsvp-b a-${a}${p.my_rsvp === a ? ' on' : ''}`} onClick={() => answer(a)}>{l}</button>)}</div>)}
      <div className="fd-rsvp-who small">
        {going.length > 0 ? <><Faces people={going} /> <b>{going.length}</b> {meeting ? (going.length === 1 ? 'can join' : 'can join') : 'going'}</> : <span className="muted">{meeting ? (mine ? 'No one has offered to join yet' : 'Be the first to offer') : 'No replies yet'}</span>}
        {maybe.length > 0 && <span className="muted"> · {maybe.length} maybe</span>}
      </div>
    </div>
  );
}

// Rules whose posts have clients and figures behind them (see modules/milestones/details).
const WITH_DETAILS = ['big_sip', 'big_investment', 'big_client', 'rm_aum', 'rm_sip_book', 'rm_clients', 'firm_aum', 'firm_sip',
  'target_hit', 'clean_sip_month', 'reviews_done'];

function Milestone({ p }) {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const canSee = user.role === 'admin' && WITH_DETAILS.includes(p.milestone);
  return (
    <div className="fd-ms">
      {p.subject ? <Avatar name={p.subject} size={46} /> : <span className="fd-ms-firm"><Trophy /></span>}
      <div className="fd-ms-txt">
        <div className="fd-ms-t">{p.title}</div>
        {p.body && <div className="fd-ms-b">{p.body}</div>}
        {canSee && <button type="button" className="fd-ms-more" onClick={() => setOpen(true)}><ListTree />See the clients and figures</button>}
      </div>
      {open && <MilestoneDetails id={p.id} onClose={() => setOpen(false)} />}
    </div>
  );
}

function Comments({ p, onChange }) {
  const [open, setOpen] = useState(false);
  const [all, setAll] = useState(null);
  const [text, setText] = useState('');
  const list = all || p.comments;
  const send = async () => {
    if (!text.trim()) return;
    try { await api.post(`/api/feed/${p.id}/comments`, { body: text.trim() }); setText(''); setAll(null); onChange(); setOpen(true); } catch (e) { toast.error(e.message); }
  };
  const more = async () => { try { setAll(await api.get(`/api/feed/${p.id}/comments`)); } catch (e) { toast.error(e.message); } };
  return (
    <div className="fd-comments">
      {(open || p.comment_count > 0) && list.length > 0 && (<>
        {p.comment_count > list.length && <button type="button" className="link small" onClick={more}>View all {p.comment_count} comments</button>}
        {list.map((c) => (
          <div className="fd-cm" key={c.id}><Avatar name={c.author} size={26} />
            <div className="fd-cm-b"><b>{c.author}</b> <span className="small muted">{ago(c.created_at)}</span><div>{c.body}</div></div></div>))}
      </>)}
      <div className="fd-cm-in">
        <input value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && send()} placeholder="Write a comment…" maxLength={1000} aria-label="Write a comment" />
        {text.trim() && <button type="button" className="btn btn-gold btn-xs" onClick={send}>Send</button>}
      </div>
    </div>
  );
}

export default function PostCard({ p, onChange }) {
  const { user } = useAuth();
  const mod = MODS.includes(user.role);
  const timed = p.kind === 'event' || p.kind === 'client_meeting';
  const react = async (r) => { try { await api.post(`/api/feed/${p.id}/react`, { reaction: r }); onChange(); } catch (e) { toast.error(e.message); } };
  const remove = async () => {
    if (!window.confirm('Remove this post?')) return;
    try { await api.del(`/api/feed/${p.id}`); toast.success('Post removed'); onChange(); } catch (e) { toast.error(e.message); }
  };
  const pin = async () => { try { await api.post(`/api/feed/${p.id}/pin`, { pinned: !p.pinned }); onChange(); } catch (e) { toast.error(e.message); } };
  const d = timed ? dayBox(p.starts_at) : null;
  const auto = !p.author_id;

  return (
    <article className={`fd-card fd-post k-${p.kind}${p.pinned ? ' pinned' : ''}`} id={p.id}>
      <header className="fd-hd">
        {auto ? <img className="fd-av fd-av-app" src="/favicon.svg" alt="" width={36} height={36} /> : <Avatar name={p.author} />}
        <div className="fd-who"><b>{auto ? 'Sangam' : p.author}</b><div className="small muted">{auto ? 'Milestone' : roleName(p.author_role)} · {ago(p.created_at)}</div></div>
        {p.pinned && <span className="fd-tag pin"><Pin />Pinned</span>}
        {p.kind === 'win' && (auto ? <span className="fd-tag win"><Award />Milestone</span> : <span className="fd-tag win"><Trophy />Win</span>)}
        {p.kind === 'event' && <span className="fd-tag ev"><CalendarDays />Event</span>}
        {p.kind === 'client_meeting' && <span className="fd-tag cm"><Handshake />Client meeting</span>}
        {(mod || p.author_id === user.id) && (
          <div className="fd-tools">
            {mod && <button type="button" className="btn btn-ghost btn-xs" onClick={pin} title={p.pinned ? 'Unpin' : 'Pin to top'}><Pin /></button>}
            <button type="button" className="btn btn-ghost btn-xs" onClick={remove} title="Remove"><Trash2 /></button>
          </div>)}
      </header>
      {timed && (
        <div className="fd-ev">
          <div className={`fd-date${isToday(p.starts_at) ? ' today' : ''}`}><span>{isToday(p.starts_at) ? 'Today' : d.mon}</span><b>{isToday(p.starts_at) ? d.time.replace(/\s?[ap]m/i, '') : d.day}</b></div>
          <div className="fd-ev-b">
            <div className="fd-ev-t">{p.title}</div>
            <div className="small muted">{isToday(p.starts_at) ? `Today at ${d.time}` : `${d.day} ${d.mon} at ${d.time}`}{p.place && <> · <MapPin className="ico-i" />{p.place}</>}</div>
            {p.client_name && <div className="small">With <b>{p.client_name}</b></div>}
          </div>
        </div>)}
      {auto ? <Milestone p={p} /> : p.body && <p className="fd-body">{p.body}</p>}
      {timed && <Rsvp p={p} onChange={onChange} />}
      <div className="fd-react">
        {REACTIONS.map(([k, e]) => (
          <button key={k} type="button" className={`fd-rx${p.mine.includes(k) ? ' on' : ''}`} onClick={() => react(k)} aria-pressed={p.mine.includes(k)} aria-label={k}>
            <span>{e}</span>{p.reactions[k] ? <b>{p.reactions[k]}</b> : null}</button>))}
      </div>
      <Comments p={p} onChange={onChange} />
    </article>
  );
}
