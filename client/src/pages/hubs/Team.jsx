import { Activity, BarChart3, HeartPulse, Medal, Target } from 'lucide-react';
import Hub from '../../components/layout/Hub';
import Leaderboard from '../Leaderboard';
import BookHealth from '../BookHealth';
import Scorecard from '../Scorecard';
import Targets from '../Targets';
import ActivityLog from '../Activity';

export default function Team() {
  return <Hub title="Team" tabs={[
    { key: 'leaderboard', label: 'Leaderboard', icon: Medal, page: Leaderboard, subtitle: 'Every RM side by side — click anyone to open their growth page' },
    { key: 'health', label: 'Book health', icon: HeartPulse, page: BookHealth, perm: 'analytics.team', subtitle: 'Growth split, concentration, PMS reach, client age and data quality' },
    { key: 'scorecard', label: 'Discipline', icon: BarChart3, page: Scorecard, subtitle: 'Reviews, follow-ups and response for each RM' },
    { key: 'targets', label: 'Targets', icon: Target, page: Targets, perm: 'targets.manage', subtitle: 'Set monthly targets and track progress' },
    { key: 'activity', label: 'Activity log', icon: Activity, page: ActivityLog, perm: 'head.view', subtitle: 'Who did what, when' },
  ]} />;
}
