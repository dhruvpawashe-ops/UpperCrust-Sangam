import { Gauge, Ticket } from 'lucide-react';
import Hub from '../../components/layout/Hub';
import Tickets from '../Tickets';
import Operations from '../Operations';

export default function Requests() {
  return <Hub title="Tickets" tabs={[
    { key: 'queue', label: 'Tickets', icon: Ticket, page: Tickets, subtitle: 'Raise a ticket to operations or any colleague — and work the ones sent to you' },
    { key: 'ops', label: 'Ops dashboard', icon: Gauge, page: Operations, perm: ['analytics.ops', 'analytics.team'], subtitle: 'SLA, workload and ageing' },
  ]} />;
}
