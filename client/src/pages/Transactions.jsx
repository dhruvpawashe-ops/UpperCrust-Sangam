// Transactions: money in, out of and between funds, from NJ's Processed Transaction Detail report.
// Pick a period and an RM; Overview lists redemptions, SWP, STP and switches; Money in, SIP book and Clients & funds
// show where money came from and went; Trends and Funds & AMCs dig into change over time, categories and fund houses.
import { Link } from 'react-router-dom';
import { ArrowLeftRight, CircleDollarSign, Landmark, Repeat, TrendingUp, Users } from 'lucide-react';
import AppShell from '../components/layout/AppShell';
import Spinner from '../components/ui/Spinner';
import RmSwitch from '../components/ui/RmSwitch';
import { Empty, Notice, Seg, Tabs } from '../components/ui/bits';
import Overview from '../components/txns/Overview';
import MoneyIn from '../components/txns/MoneyIn';
import SipBook from '../components/txns/SipBook';
import People from '../components/txns/People';
import Trends from '../components/txns/Trends';
import FundsFlow from '../components/txns/FundsFlow';
import { presets, RANGES } from '../components/txns/periods';
import { api } from '../lib/api';
import { useApi } from '../lib/useApi';
import { useAuth } from '../lib/auth';
import { useFilters } from '../lib/useFilters';
import { fdate } from '../lib/formatters';

const TABS = [['overview', 'Overview', ArrowLeftRight], ['money', 'Money in', CircleDollarSign], ['sips', 'SIP book', Repeat], ['people', 'Clients & funds', Users], ['trends', 'Trends', TrendingUp], ['funds', 'Funds & AMCs', Landmark]];
const OWN = ['overview', 'trends', 'funds']; // tabs that load their own data

export default function Transactions() {
  const { can } = useAuth();
  const [f, set] = useFilters({ tab: 'overview', range: 'q' });
  const [from, to] = presets()[f.range] || presets().q;
  const base = { from, to, userId: f.userId };
  const sum = useApi(() => api.get('/api/transactions/summary', base), [from, to, f.userId]);
  const more = useApi(() => (OWN.includes(f.tab) ? Promise.resolve(null) : api.get('/api/transactions/insights', base)), [from, to, f.userId, OWN.includes(f.tab)]);

  if (!sum.data) return <AppShell title="Transactions"><Spinner /></AppShell>;
  const s = sum.data;
  if (!s.coverage?.n) {
    return (
      <AppShell title="Transactions" subtitle="Money in, out and between funds">
        <Empty title="No transaction report loaded yet">
          Download NJ’s Processed Transaction Detail report, both the purchase side and the redemption side, and load them under {can('imports.manage') ? <Link to="/data?tab=txn">NJ data upload → Transactions</Link> : 'NJ data upload'}.
        </Empty>
      </AppShell>
    );
  }
  const d = more.data;
  return (
    <AppShell title="Transactions" subtitle={`Money in, out and between funds · loaded ${fdate(s.coverage.from)} to ${fdate(s.coverage.to)}`}
      actions={<RmSwitch value={f.userId} onChange={(v) => set({ userId: v })} wholeTeam />}>
      {!s.coverage.has_out && <Notice tone="red">Only the purchase side of the report is loaded, so redemptions and SWP show nothing yet. Load the redemption side of the same NJ report.</Notice>}
      <Tabs tabs={TABS} value={f.tab} onChange={(tab) => set({ tab })} />
      <div className="toolbar"><Seg options={RANGES} value={f.range} onChange={(v) => set({ range: v })} /></div>
      {f.tab === 'overview' && <Overview s={s} base={base} f={f} set={set} />}
      {f.tab === 'trends' && <Trends base={base} />}
      {f.tab === 'funds' && <FundsFlow base={base} />}
      {!OWN.includes(f.tab) && (!d ? <Spinner /> : (<>
        {f.tab === 'money' && <MoneyIn d={d} totals={s.totals} />}
        {f.tab === 'sips' && <SipBook d={d} base={base} />}
        {f.tab === 'people' && <People d={d} base={base} />}
      </>))}
    </AppShell>
  );
}
