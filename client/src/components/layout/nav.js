// What each person sees in the sidebar. Kept short on purpose: daily work first, admin last.
// perm: checked with can(); hideFor: roles that should not see the item (e.g. "My growth" for people without a client book).
import {
  ArrowLeftRight, Gauge, LifeBuoy, MessagesSquare, UsersRound, Zap, Sun, Repeat, ListChecks, CalendarCheck, Ticket, Sparkles, Users, Layers, TrendingUp, Trophy, BarChart3, UploadCloud, Settings,
} from 'lucide-react';

const LEADERS = ['admin', 'head', 'management'];

export const FEATURED = [
  { label: 'Command centre', icon: Zap, href: '/command', perm: 'head.view', onlyFor: ['admin', 'head', 'management'], dot: true },
  { label: 'Today', icon: Sun, href: '/today', hideFor: LEADERS },
  { label: 'My growth', icon: TrendingUp, href: '/growth', perm: 'sales.work', hideFor: LEADERS, hint: 'Your book, sales, leaderboard, targets and contests' },
  { label: 'Team feed', icon: MessagesSquare, href: '/feed', hint: 'News, wins, events and client meetings' },
];

export const NAV = [
  { group: 'My work', items: [
    { label: 'Tickets', icon: Ticket, href: '/requests', hint: 'Tickets to operations or colleagues', badge: 'tickets' },
    { label: 'SIPs', icon: Repeat, href: '/sips', perm: ['sales.work', 'analytics.team'], hint: 'Bounces, closed SIPs, debit calendar' },
    { label: 'To-do', icon: ListChecks, href: '/todo', perm: 'sales.work', hint: 'Suggested calls and your tasks' },
    { label: 'My to-do', icon: ListChecks, href: '/my-todo', onlyFor: ['ops_manager', 'ops_executive'], hint: 'Tasks you’ve been given, by anyone' },
    { label: 'Quarterly reviews', icon: CalendarCheck, href: '/reviews', perm: 'sales.work', hint: 'Meet every client each quarter' },
    { label: 'Leads', icon: Sparkles, href: '/leads', perm: 'sales.work', hint: 'New prospects' },
  ] },
  { group: 'Clients', items: [
    { label: 'Clients', icon: Users, href: '/clients', perm: 'investors.read', hint: 'Every investor and family' },
    { label: 'Cross-sell', icon: Layers, href: '/cross-sell', perm: 'sales.work', hint: 'Insurance, PMS, FD gaps' },
    { label: 'Transactions', icon: ArrowLeftRight, href: '/transactions', perm: 'investors.read', hint: 'Redemptions, SWP, STP and switches' },
  ] },
  { group: 'Performance', items: [
    { label: 'My team', icon: UsersRound, href: '/my-team', perm: 'team.juniors', onlyFor: ['senior_rm'], hint: 'How the RMs who report to you are doing' },
    { label: 'Cockpit', icon: Gauge, href: '/cockpit', perm: 'analytics.team', hint: 'RM grid, review meetings, move clients, bulk targets' },
    { label: 'Team', icon: BarChart3, href: '/team', perm: 'analytics.team', hint: 'Leaderboard, discipline, targets, activity' },
    { label: 'Contests', icon: Trophy, href: '/contests', perm: 'contests.manage', hint: 'Competitions among RMs' },
  ] },
  { group: 'Admin', items: [
    { label: 'NJ data upload', icon: UploadCloud, href: '/data', perm: ['imports.view', 'imports.manage'], hint: 'Investor List, SIP report, Business Insight, transactions' },
    { label: 'Settings', icon: Settings, href: '/settings', perm: 'users.manage', hint: 'People, mapping, SLAs, questions' },
  ] },
  { group: 'Help', items: [
    { label: 'Help and FAQs', icon: LifeBuoy, href: '/help', hint: 'Answers, and a guided tour of every feature' },
  ] },
];

export const visible = (item, { can, user }) => (!item.perm || can(item.perm))
  && !(item.hideFor || []).includes(user?.role) && (!item.onlyFor || item.onlyFor.includes(user?.role));

export const allItems = () => [...FEATURED, ...NAV.flatMap((g) => g.items)];
