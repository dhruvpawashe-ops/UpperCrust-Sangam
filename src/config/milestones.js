'use strict';
// Built-in milestone rules for automatic posts on the team feed. Admins can switch any rule off or change its
// amounts in Settings → Milestones (stored in milestone_settings); these are the defaults.
// unit: money (₹) · count · none. "steps" are the marks that trigger a post; for single-threshold rules it is the minimum.
const CR = 1e7; const L = 1e5;

const RULES = [
  // After an NJ report upload: crossing a mark (posted once ever per person per mark).
  { code: 'rm_aum', group: 'After a client report upload', unit: 'money', steps: [10 * CR, 25 * CR, 50 * CR, 100 * CR, 250 * CR, 500 * CR],
    label: 'RM crosses an AUM mark', help: 'The AUM an RM manages crosses one of these amounts.' },
  { code: 'rm_sip_book', group: 'After a client report upload', unit: 'money', steps: [5 * L, 10 * L, 25 * L, 50 * L, 1 * CR],
    label: 'RM crosses a SIP-book mark', help: 'An RM’s live SIPs (₹ a month) cross one of these amounts.' },
  { code: 'rm_clients', group: 'After a client report upload', unit: 'count', steps: [50, 100, 250, 500, 1000],
    label: 'RM reaches a client count', help: 'Clients with money invested or a live SIP.' },
  { code: 'firm_aum', group: 'After a client report upload', unit: 'money', steps: [100 * CR, 250 * CR, 500 * CR, 750 * CR, 1000 * CR, 1500 * CR, 2000 * CR, 5000 * CR],
    label: 'Firm crosses an AUM mark', help: 'Everyone is told.' },
  { code: 'firm_sip', group: 'After a client report upload', unit: 'money', steps: [25 * L, 50 * L, 1 * CR, 2 * CR, 5 * CR],
    label: 'Firm crosses a SIP-book mark', help: 'The firm’s live SIPs (₹ a month). Everyone is told.' },
  // After an NJ report upload: one big piece of business.
  { code: 'big_sip', group: 'After a client report upload', unit: 'money', steps: [25_000],
    label: 'Big new SIP', help: 'A client starts or raises a SIP by at least this much a month.' },
  { code: 'big_investment', group: 'After a client report upload', unit: 'money', steps: [50 * L],
    label: 'Big fresh investment', help: 'A client invests at least this much in one go.' },
  { code: 'big_client', group: 'After a client report upload', unit: 'money', steps: [1 * CR],
    label: 'Big new client', help: 'A new client joins with at least this much AUM.' },
  // Targets, contests, discipline.
  { code: 'target_hit', group: 'Targets and contests', unit: 'none', steps: null,
    label: 'Monthly target hit', help: 'An RM reaches 100% of a target for the month. Checked after each upload and every morning.' },
  { code: 'contest_won', group: 'Targets and contests', unit: 'none', steps: null,
    label: 'Contest winner', help: 'Posted when a contest ends.' },
  { code: 'clean_sip_month', group: 'Targets and contests', unit: 'count', steps: [50],
    label: 'Clean SIP month', help: 'Every SIP instalment of an RM’s clients went through last month (needs at least this many). Checked once last month’s SIP report is in.' },
  { code: 'reviews_done', group: 'Targets and contests', unit: 'count', steps: [10],
    label: 'Every client met this quarter', help: 'An RM finishes quarterly reviews for all their clients (needs at least this many clients).' },
  // People.
  { code: 'birthday', group: 'People', unit: 'none', steps: null,
    label: 'Birthdays', help: 'Posted at 9 am. Needs a birthday in Settings → People.' },
  { code: 'work_anniversary', group: 'People', unit: 'none', steps: null,
    label: 'Work anniversaries', help: 'Posted at 9 am. Needs a joining date in Settings → People.' },
];

module.exports = { RULES, BY_CODE: Object.fromEntries(RULES.map((r) => [r.code, r])) };
