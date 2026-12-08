import { ListChecks, Target } from 'lucide-react';
import Hub from '../../components/layout/Hub';
import Actions from '../Actions';
import Tasks from '../Tasks';

export default function Todo() {
  return <Hub title="To-do" tabs={[
    { key: 'actions', label: 'Suggested calls', icon: Target, page: Actions, subtitle: 'Who to call and why — worked out from the NJ report, reviews and alerts' },
    { key: 'tasks', label: 'My tasks', icon: ListChecks, page: Tasks, subtitle: 'Follow-ups you or your manager created' },
  ]} />;
}
