import { Target, TrendingUp, Trophy } from 'lucide-react';
import Hub from '../../components/layout/Hub';
import Performance from '../Performance';
import Targets from '../Targets';
import Contests from '../Contests';

export default function Growth() {
  return <Hub title="My growth" tabs={[
    { key: 'numbers', label: 'My numbers', icon: TrendingUp, page: Performance, subtitle: 'Your results over any period, against the team' },
    { key: 'targets', label: 'Targets', icon: Target, page: Targets, subtitle: 'This month’s targets and how far along you are' },
    { key: 'contests', label: 'Contests', icon: Trophy, page: Contests, subtitle: 'Live competitions and where you stand' },
  ]} />;
}
