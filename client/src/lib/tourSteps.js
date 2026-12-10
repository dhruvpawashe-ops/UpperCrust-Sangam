// Guided tour steps. Each step opens a page and points at one thing on it.
// target: CSS selectors tried in order — the first one visible on screen is highlighted; none visible = a centred card.
// perm: shown only if the person can use that page. who: 'rm' | 'lead' | 'ops' | 'all'.
const HDR = '.pg-hdr h1';
const TABS = '[data-tour=tabs]';

export const STEPS = [
  { who: 'all', path: null, title: 'Welcome to Sangam', body: 'A two-minute walk across the screens you’ll use every day. Use Next, or the arrow keys. You can leave any time.' },
  { who: 'rm', path: '/today', target: [HDR], title: 'Today — your home page', body: 'What changed in the latest NJ report, birthdays, bounced SIPs and the first calls worth making. Start every morning here.' },
  { who: 'lead', path: '/command', perm: 'head.view', target: [HDR], title: 'Command centre', body: 'Firm AUM, review coverage, service desk health and live activity. Click any bar to drill into that RM.' },
  { who: 'all', path: null, keep: true, target: ['[data-tour=new]'], title: '+ New, from anywhere', body: 'Log a call, record a review, add a task or a lead, or raise a ticket — without leaving the page you’re on.' },
  { who: 'all', path: null, keep: true, target: ['[data-tour=jump]', '[data-tour=menu]'], title: 'Find anything fast', body: 'Press Ctrl+K (or “Jump to…” in the menu) and type a client’s name, PAN or mobile — or the name of any page.' },
  { who: 'rm', path: '/todo', perm: 'sales.work', target: [TABS, HDR], title: 'To-do: who to call and why', body: 'Suggested calls come from the NJ data — SIP stopped, money redeemed, step-up due. Log the call, then mark it Won or Lost. Your tasks sit in the next tab.' },
  { who: 'all', path: '/clients', perm: 'investors.read', target: ['.cards', HDR], title: 'Clients', body: 'Every client and family. Tap a card to filter, open a client for their holdings, SIPs, history and the one-page Wealth card.' },
  { who: 'all', path: '/sips', perm: ['sales.work', 'analytics.team'], target: [TABS, HDR], title: 'SIPs', body: 'Last month’s bounces with the reason and a ready WhatsApp, SIPs that closed this year, and debits coming up in the next 7 days.' },
  { who: 'rm', path: '/reviews', perm: 'sales.work', target: [HDR], title: 'Quarterly reviews', body: 'Meet every client each quarter. Pick someone from “Still to meet”, record the meeting and tick the products they hold.' },
  { who: 'all', path: '/requests', target: [TABS, HDR], title: 'Tickets', body: 'Send paperwork to operations or ask any colleague. You can attach files, edit or withdraw what you raised, and rate the help once it’s done.' },
  { who: 'rm', path: '/growth', perm: 'sales.work', target: [TABS, HDR], title: 'My growth', body: 'Your book, sales and effort, plus call lists, the leaderboard, targets, notes from review meetings and contests.' },
  { who: 'rm', path: '/leads', perm: 'sales.work', target: [HDR], title: 'Leads', body: 'New prospects, from first call to won. Add one from + New as soon as you meet someone.' },
  { who: 'rm', path: '/cross-sell', perm: 'sales.work', target: [HDR], title: 'Cross-sell', body: 'Clients missing insurance, PMS, FD and more — pick a product to get the list.' },
  { who: 'lead', path: '/cockpit', perm: 'analytics.team', target: [TABS, HDR], title: 'Cockpit', body: 'Every RM on every measure, review meetings, trends, moving clients, bulk targets and who downloaded what.' },
  { who: 'lead', path: '/cockpit', perm: 'analytics.team', target: ['.heat-name button.link', HDR], title: 'Review meetings', body: 'Click an RM to open everything about them for a one-to-one. Save notes and agreed actions — they land on the RM’s to-do list.' },
  { who: 'lead', path: '/team', perm: 'analytics.team', target: [TABS, HDR], title: 'Team', body: 'Leaderboard, book health, discipline, monthly targets and the activity log.' },
  { who: 'lead', path: '/data', perm: ['imports.view', 'imports.manage'], target: ['.upl-steps', HDR], title: 'NJ data upload', body: 'Each month: 1 Investor List, 2 SIP report, 3 Business Insight. Nothing changes until you check and Commit, and the latest upload can be undone.' },
  { who: 'all', path: '/feed', target: ['.fd-compose', HDR], title: 'Team feed', body: 'Share news and wins, invite everyone to a meeting, or ask a colleague to join a client visit. People react, comment and say if they’re coming.' },
  { who: 'all', path: null, keep: true, target: ['[data-tour=alerts]'], title: 'Alerts', body: 'Tickets sent to you, review meeting notes and other things that need you show up here.' },
  { who: 'all', path: '/help', target: ['[data-tour=faq-search]', HDR], title: 'Help and FAQs', body: 'Answers to the common questions live here, and you can take this tour again any time. That’s it — you’re ready.' },
];

export function stepsFor(aud, can) {
  return STEPS.filter((s) => (s.who === 'all' || s.who === aud) && (!s.perm || can(s.perm)));
}
