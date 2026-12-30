// SIPs: one place to look after every SIP — the book, bounces to fix, closed SIPs to win back, debits coming up.
import { AlertTriangle, BarChart3, CalendarDays, Microscope, Repeat, XCircle } from 'lucide-react';
import Hub from '../../components/layout/Hub';
import SipOverview from '../sips/SipOverview';
import SipBounces from '../sips/SipBounces';
import SipClosed from '../sips/SipClosed';
import SipCalendar from '../sips/SipCalendar';
import SipByRm from '../sips/SipByRm';
import SipAnalysis from '../sips/SipAnalysis';

export default function Sips() {
  return <Hub title="SIPs" tabs={[
    { key: 'overview', label: 'Overview', icon: Repeat, page: SipOverview, subtitle: 'Your SIP book and how last month’s debits went' },
    { key: 'bounces', label: 'Bounces', icon: AlertTriangle, page: SipBounces, subtitle: 'SIPs that did not go through — fix each before the next date' },
    { key: 'closed', label: 'Closed SIPs', icon: XCircle, page: SipClosed, subtitle: 'Clients whose SIPs closed this year — win them back' },
    { key: 'calendar', label: 'Next 7 days', icon: CalendarDays, page: SipCalendar, subtitle: 'Debits coming up — remind anyone who bounced before' },
    { key: 'analysis', label: 'Analysis', icon: Microscope, page: SipAnalysis, subtitle: 'Why SIPs bounce, who recovers them, and which clients keep bouncing' },
    { key: 'rms', label: 'By RM', icon: BarChart3, page: SipByRm, perm: 'analytics.team', subtitle: 'Every RM’s SIP book, growth and bounce rate' },
  ]} />;
}
