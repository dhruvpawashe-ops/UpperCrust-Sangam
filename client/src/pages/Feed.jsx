// Team feed: news, wins, firm events with RSVPs and client meetings anyone free can join.
import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import AppShell from '../components/layout/AppShell';
import Spinner from '../components/ui/Spinner';
import { Empty } from '../components/ui/bits';
import Composer from '../components/feed/Composer';
import PostCard from '../components/feed/PostCard';
import Upcoming from '../components/feed/Upcoming';
import { api } from '../lib/api';
import { useApi } from '../lib/useApi';
import { MessagesSquare } from 'lucide-react';

const FILTERS = [['', 'Everything'], ['events', 'Events and meetings'], ['win', 'Wins'], ['post', 'Posts']];

export default function Feed() {
  const loc = useLocation();
  const [kind, setKind] = useState('');
  const [older, setOlder] = useState([]);
  const feed = useApi(() => api.get('/api/feed', { kind: kind || undefined }), [kind]);
  const up = useApi(() => api.get('/api/feed/upcoming'), []);
  const refresh = () => { feed.reload(); up.reload(); setOlder([]); };
  const go = (id) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  useEffect(() => { if (feed.data && loc.hash) setTimeout(() => go(loc.hash.slice(1)), 200); }, [feed.data, loc.hash]);
  const rows = [...(feed.data?.rows || []), ...older];
  const more = async () => {
    const last = rows[rows.length - 1];
    const r = await api.get('/api/feed', { kind: kind || undefined, before: last.created_at });
    setOlder((o) => [...o, ...r.rows]);
  };

  return (
    <AppShell title="Team feed" subtitle="News, wins, events and client meetings — for the whole firm">
      <div className="fd-wrap">
        <div className="fd-main">
          <Composer onPosted={refresh} />
          <div className="tabs sub fd-filter">{FILTERS.map(([k, l]) => <button key={k} type="button" className={`tab${kind === k ? ' active' : ''}`} onClick={() => { setKind(k); setOlder([]); }}>{l}</button>)}</div>
          {!feed.data ? <Spinner /> : !rows.length ? <Empty icon={MessagesSquare} title="Start the conversation">Share a win, invite everyone to a meeting, or ask a colleague to join a client visit.</Empty>
            : rows.map((p) => <PostCard key={p.id} p={p} onChange={() => { feed.reload(); up.reload(); }} />)}
          {(older.length ? older.length % 30 === 0 : feed.data?.more) && <button type="button" className="tbl-more" onClick={more}>Show older posts</button>}
        </div>
        <aside className="fd-side">{up.data && <Upcoming rows={up.data} onOpen={go} />}</aside>
      </div>
    </AppShell>
  );
}
