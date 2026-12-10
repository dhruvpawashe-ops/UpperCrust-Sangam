// Senior RM: how the RMs who report to them are doing, side by side with their own numbers.
// Tap anyone to open their growth page (book, call lists, SIPs). Who reports to whom is set by the admin.
import { useNavigate } from 'react-router-dom';
import { UsersRound } from 'lucide-react';
import AppShell from '../components/layout/AppShell';
import DataTable from '../components/ui/DataTable';
import Spinner from '../components/ui/Spinner';
import KPICard from '../components/ui/KPICard';
import { Empty } from '../components/ui/bits';
import { api } from '../lib/api';
import { useApi } from '../lib/useApi';
import { useAuth } from '../lib/auth';
import { fc, num, pct } from '../lib/formatters';

export default function MyTeam() {
  const nav = useNavigate();
  const { user, juniors } = useAuth();
  const { data } = useApi(() => api.get('/api/insights/leaderboard'), []);
  if (!juniors.length) {
    return <AppShell title="My team"><Empty icon={UsersRound} title="No one reports to you yet">Ask your admin to set you as “Reports to” for your junior RMs in Settings → People.</Empty></AppShell>;
  }
  if (!data) return <AppShell title="My team"><Spinner /></AppShell>;
  const team = data.rows.filter((r) => juniors.includes(r.id));
  const me = data.rows.find((r) => r.id === user.id);
  const sum = (k) => team.reduce((a, r) => a + (Number(r[k]) || 0), 0);
  const rows = [...team].sort((a, b) => (Number(b.aum) || 0) - (Number(a.aum) || 0));

  return (
    <AppShell title="My team" subtitle={`${team.length} RM${team.length === 1 ? '' : 's'} report to you · NJ report as on the latest upload`}>
      <div className="cards">
        <KPICard label="Team book (AUM)" value={fc(sum('aum'))} sub={me ? `Yours ${fc(me.aum)}` : ''} variant="gold" />
        <KPICard label="Team live SIP" value={fc(sum('live_sip'))} sub={me ? `Yours ${fc(me.live_sip)}` : ''} variant="grn" />
        <KPICard label="Team clients" value={num(sum('clients'))} sub={me ? `Yours ${num(me.clients)}` : ''} />
        <KPICard label="Calls logged (30 days)" value={num(sum('calls_30'))} sub="by your team" />
      </div>
      <DataTable title="Your juniors" rows={rows} onRowClick={(r) => nav(`/growth?userId=${r.id}`)} exportName="My team"
        cols={[
          { key: 'full_name', label: 'RM', sort: true, render: (r) => <><b>{r.full_name}</b><div className="small muted">{r.branch}</div></> },
          { key: 'aum', label: 'AUM', align: 'r', sort: true, primary: true, render: (r) => fc(r.aum) },
          { key: 'live_sip', label: 'Live SIP', align: 'r', sort: true, render: (r) => fc(r.live_sip) },
          { key: 'clients', label: 'Clients', align: 'r', sort: true, render: (r) => num(r.clients) },
          { key: 'net_sip_fy', label: 'Net SIP this FY', align: 'r', sort: true, render: (r) => fc(r.net_sip_fy) },
          { key: 'bounce_rate', label: 'SIP bounce rate', align: 'r', sort: true, render: (r) => pct(r.bounce_rate, 1) },
          { key: 'q_coverage', label: 'Reviews this quarter', align: 'r', sort: true, render: (r) => pct(r.q_coverage, 0) },
          { key: 'calls_30', label: 'Calls (30 days)', align: 'r', sort: true, render: (r) => num(r.calls_30) },
        ]} />
    </AppShell>
  );
}
