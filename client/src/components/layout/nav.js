// What each person sees in the sidebar. Kept short on purpose: daily work first, admin last.
// perm: checked with can(); hideFor: roles that should not see the item (e.g. "My growth" for people without a client book).
import {
  Zap, Sun, ListChecks, CalendarCheck, LifeBuoy, Sparkles, Users, Layers, TrendingUp, Trophy, BarChart3, UploadCloud, Settings,
} from 'lucide-react';

const LEADERS = ['admin', 'head', 'management'];

export const FEATURED = [
  { label: 'Command centre', icon: Zap, href: '/command', perm: 'head.view', onlyFor: ['admin', 'head', 'management'], dot: true },
  { label: 'Today', icon: Sun, href: '/today', hideFor: LEADERS },
];

export const NAV = [
  { group: 'My work', items: [
    { label: 'To-do', icon: ListChecks, href: '/todo', perm: 'sales.work', hint: 'Suggested calls and your tasks' },
    { label: 'Quarterly reviews', icon: CalendarCheck, href: '/reviews', perm: 'sales.work', hint: 'Meet every client each quarter' },
    { label: 'Service requests', icon: LifeBuoy, href: '/requests', hint: 'Requests to operations' },
    { label: 'Leads', icon: Sparkles, href: '/leads', perm: 'sales.work', hint: 'New prospects' },
  ] },
  { group: 'Clients', items: [
    { label: 'Clients', icon: Users, href: '/clients', perm: 'investors.read', hint: 'Every investor and family' },
    { label: 'Cross-sell', icon: Layers, href: '/cross-sell', perm: 'sales.work', hint: 'Insurance, PMS, FD gaps' },
  ] },
  { group: 'Performance', items: [
    { label: 'My growth', icon: TrendingUp, href: '/growth', perm: 'sales.work', hideFor: LEADERS, hint: 'Your numbers, targets and contests' },
    { label: 'Team', icon: BarChart3, href: '/team', perm: 'analytics.team', hint: 'Every RM side by side' },
    { label: 'Contests', icon: Trophy, href: '/contests', perm: 'contests.manage', hint: 'Competitions among RMs' },
  ] },
  { group: 'Admin', items: [
    { label: 'NJ data upload', icon: UploadCloud, href: '/data', perm: ['imports.view', 'imports.manage'], hint: 'Weekly Business Insight report' },
    { label: 'Settings', icon: Settings, href: '/settings', perm: 'users.manage', hint: 'People, mapping, SLAs, questions' },
  ] },
];

export const visible = (item, { can, user }) => (!item.perm || can(item.perm))
  && !(item.hideFor || []).includes(user?.role) && (!item.onlyFor || item.onlyFor.includes(user?.role));

export const allItems = () => [...FEATURED, ...NAV.flatMap((g) => g.items)];
