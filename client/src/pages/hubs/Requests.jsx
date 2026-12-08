import { Gauge, LifeBuoy } from 'lucide-react';
import Hub from '../../components/layout/Hub';
import Tickets from '../Tickets';
import Operations from '../Operations';

export default function Requests() {
  return <Hub title="Service requests" tabs={[
    { key: 'queue', label: 'Requests', icon: LifeBuoy, page: Tickets, subtitle: 'Paperwork and changes sent to operations, tracked against SLA' },
    { key: 'ops', label: 'Ops dashboard', icon: Gauge, page: Operations, perm: ['analytics.ops', 'analytics.team'], subtitle: 'SLA, workload and ageing for the operations team' },
  ]} />;
}
