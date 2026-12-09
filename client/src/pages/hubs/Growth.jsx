import { CalendarClock, ListChecks, Medal, Target, TrendingUp, Trophy } from 'lucide-react';
import Hub from '../../components/layout/Hub';
import MyGrowth from '../MyGrowth';
import Leaderboard from '../Leaderboard';
import CallLists from '../CallLists';
import Targets from '../Targets';
import Contests from '../Contests';
import Meetings from '../cockpit/Meetings';

export default function Growth() {
  return <Hub title="My growth" tabs={[
    { key: 'numbers', label: 'My growth', icon: TrendingUp, page: MyGrowth, subtitle: 'Your book, sales, momentum and effort — all in one place' },
    { key: 'lists', label: 'Call lists', icon: ListChecks, page: CallLists, subtitle: 'PMS prospects, SIP step-ups, family gaps, asset mix and losses' },
    { key: 'leaderboard', label: 'Leaderboard', icon: Medal, page: Leaderboard, subtitle: 'Every RM side by side' },
    { key: 'targets', label: 'Targets', icon: Target, page: Targets, subtitle: 'This month’s targets and how far along you are' },
    { key: 'meetings', label: 'Review meetings', icon: CalendarClock, page: Meetings, subtitle: 'Notes and agreed actions from your review meetings' },
    { key: 'contests', label: 'Contests', icon: Trophy, page: Contests, subtitle: 'Live competitions and where you stand' },
  ]} />;
}
