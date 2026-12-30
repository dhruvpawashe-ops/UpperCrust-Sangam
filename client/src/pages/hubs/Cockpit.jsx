import { ArrowRightLeft, CalendarClock, FileDown, Gauge, Grid3X3, LineChart, Target } from 'lucide-react';
import Hub from '../../components/layout/Hub';
import Grid from '../cockpit/Grid';
import Trends from '../cockpit/Trends';
import Momentum from '../cockpit/Momentum';
import MoveClients from '../cockpit/MoveClients';
import BulkTargets from '../cockpit/BulkTargets';
import Meetings from '../cockpit/Meetings';
import Exports from '../cockpit/Exports';

export default function Cockpit() {
  return <Hub title="Cockpit" tabs={[
    { key: 'grid', label: 'RM grid', icon: Grid3X3, page: Grid, subtitle: 'Every RM on every measure — green leads the team, red trails it' },
    { key: 'meetings', label: 'Review meetings', icon: CalendarClock, page: Meetings, subtitle: 'One-to-one reviews with RMs and how agreed actions are going' },
    { key: 'trends', label: 'Trends', icon: LineChart, page: Trends, subtitle: 'The book report by report, from every upload' },
    { key: 'momentum', label: 'Momentum', icon: Gauge, page: Momentum, subtitle: 'Each RM report by report: growing or slipping, new money or market' },
    { key: 'move', label: 'Move clients', icon: ArrowRightLeft, page: MoveClients, perm: 'clients.reassign', subtitle: 'Hand clients to another RM — the move survives NJ uploads' },
    { key: 'targets', label: 'Bulk targets', icon: Target, page: BulkTargets, perm: 'targets.manage', subtitle: 'One target for many RMs at once' },
    { key: 'exports', label: 'Downloads', icon: FileDown, page: Exports, perm: 'head.view', subtitle: 'Who downloaded which Excel file in the last 90 days' },
  ]} />;
}
