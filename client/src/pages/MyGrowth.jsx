// My growth: everything about one RM's book and effort on one screen — the centre of an RM's day.
import { useNavigate } from 'react-router-dom';
import AppShell from '../components/layout/AppShell';
import Spinner from '../components/ui/Spinner';
import { Notice, Select } from '../components/ui/bits';
import BookOverview from '../components/growth/BookOverview';
import Standing, { ranks } from '../components/growth/Standing';
import HealthScore from '../components/growth/HealthScore';
import Momentum from '../components/growth/Momentum';
import SalesYear from '../components/growth/SalesYear';
import Activity from '../components/growth/Activity';
import BookShape from '../components/growth/BookShape';
import TopClients from '../components/growth/TopClients';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useApi } from '../lib/useApi';
import { useFilters } from '../lib/useFilters';

export default function MyGrowth() {
  const nav = useNavigate();
  const { user, isManager, salesPeople } = useAuth();
  const [f, set] = useFilters({ horizon: 'this_month' });
  const who = f.userId || (isManager() && !salesPeople.some((u) => u.id === user.id) ? salesPeople[0]?.id : user.id);
  const book = useApi(() => api.get('/api/insights/book', { userId: who }), [who]);
  const board = useApi(() => api.get('/api/insights/leaderboard'), []);
  const score = useApi(() => api.get('/api/insights/score', { userId: who }), [who]);
  const b = book.data;
  const rank = board.data ? ranks(board.data.rows, who) : {};
  const name = salesPeople.find((u) => u.id === who)?.full_name;

  return (
    <AppShell title={who === user.id ? 'My growth' : `Growth · ${name || ''}`} subtitle="Book, sales, momentum and effort — all in one place"
      actions={isManager() && <Select value={who} onChange={(v) => set({ userId: v })} options={salesPeople.map((u) => [u.id, u.full_name])} style={{ width: 'auto' }} />}>
      {!b ? <Spinner /> : !b.batch ? <Notice>No NJ report has been uploaded yet.</Notice> : (<>
        <BookOverview b={b} onTier={(p) => nav(`/clients?tier=${p.key}${who !== user.id ? `&ownerId=${who}` : ''}`)} />
        {board.data && <Standing rank={rank} onOpen={() => set({ tab: 'leaderboard' })} />}
        <HealthScore data={score.data} />
        <Momentum b={b} />
        <SalesYear b={b} rank={rank} />
        <Activity userId={who} horizon={f.horizon} onHorizon={(h) => set({ horizon: h })} />
        <div className="eyebrow" style={{ marginTop: 8 }}>How the book is built</div>
        <BookShape b={b} onTier={(p) => nav(`/clients?tier=${p.key}`)} />
        <TopClients b={b} />
      </>)}
    </AppShell>
  );
}
