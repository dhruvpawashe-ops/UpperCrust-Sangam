import { Activity, BarChart3, Target } from 'lucide-react';
import Hub from '../../components/layout/Hub';
import Scorecard from '../Scorecard';
import Targets from '../Targets';
import ActivityLog from '../Activity';

export default function Team() {
  return <Hub title="Team" tabs={[
    { key: 'scorecard', label: 'Scorecard', icon: BarChart3, page: Scorecard, subtitle: 'Every RM side by side — click anyone for their details' },
    { key: 'targets', label: 'Targets', icon: Target, page: Targets, perm: 'targets.manage', subtitle: 'Set monthly targets and track progress' },
    { key: 'activity', label: 'Activity log', icon: Activity, page: ActivityLog, perm: 'head.view', subtitle: 'Who did what, when' },
  ]} />;
}
