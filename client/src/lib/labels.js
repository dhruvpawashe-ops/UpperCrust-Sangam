import { CalendarCheck, CheckCircle2, LifeBuoy, ListChecks, LogIn, MessageSquare, Sparkles, Trophy, UploadCloud } from 'lucide-react';

// Human names for codes the server sends.
const OPP_TYPES = {
  NEED_GAP_LUMPSUM: 'Lumpsum need gap', NEED_GAP_SIP: 'SIP need gap', NO_SIP: 'No SIP running', SIP_TOPUP: 'SIP top-up due',
  ELSS_SEASON: 'Tax-saving (ELSS)', WIN_BACK: 'Win back dormant', REVIEW_DUE: 'Quarterly review due', LOW_XIRR: 'Low returns — review',
  EWA_ACTIVATION: 'Activate EWA', SIP_STOPPED: 'SIP stopped', SIP_REDUCED: 'SIP reduced', BIG_REDEMPTION: 'Large redemption',
  WELCOME: 'Welcome new investor', MANUAL: 'Manual action',
};
export const oppType = (t) => OPP_TYPES[t] || (t?.startsWith('XSELL_') ? `Cross-sell · ${t.slice(6).replace(/_/g, ' ').toLowerCase()}` : t);

export const EVENTS = {
  sip_started: ['SIP started', 'pos'], sip_stopped: ['SIP stopped', 'neg'], sip_increased: ['SIP increased', 'pos'], sip_reduced: ['SIP reduced', 'neg'],
  redemption: ['Redemption', 'neg'], fresh_investment: ['Fresh investment', 'pos'], aum_zero: ['Fully redeemed', 'neg'], reactivated: ['Reactivated', 'pos'],
  new_investor: ['New investor', 'pos'], rm_changed: ['RM changed', ''], returned_to_feed: ['Back in NJ feed', ''], dropped_from_feed: ['Left NJ feed', 'neg'],
};

export const LEAD_STAGES = [['new', 'New'], ['contacted', 'Contacted'], ['meeting', 'Meeting'], ['proposal', 'Proposal'], ['won', 'Won'], ['lost', 'Lost']];
export const LEAD_SOURCES = ['referral', 'existing_client', 'walk_in', 'seminar', 'social_media', 'website', 'cold_call', 'partner', 'other'];
export const LEAD_PRODUCTS = ['sip', 'lumpsum', 'elss', 'pms', 'insurance', 'fd_bonds', 'nps', 'other'];

export const TICKET_FLOW = {
  open: ['in_progress', 'cancelled'], in_progress: ['pending_client', 'pending_amc', 'resolved', 'cancelled'],
  pending_client: ['in_progress', 'resolved', 'cancelled'], pending_amc: ['in_progress', 'resolved', 'cancelled'], resolved: ['closed', 'in_progress'],
};
export const TICKET_ACTIVE = ['open', 'in_progress', 'pending_client', 'pending_amc'];

export const FEED_KINDS = { interaction: [MessageSquare, 'Interaction'], review: [CalendarCheck, 'Review'], ticket: [LifeBuoy, 'Request'], task: [ListChecks, 'Task'],
  lead: [Sparkles, 'Lead'], conversion: [CheckCircle2, 'Conversion'], import: [UploadCloud, 'NJ import'], contest: [Trophy, 'Contest'], login: [LogIn, 'Sign-in'] };

export const HORIZONS = [['this_month', 'This month'], ['last_month', 'Last month'], ['this_quarter', 'This quarter'], ['last_quarter', 'Last quarter'],
  ['fy_to_date', 'FY to date'], ['last_30', 'Last 30 days'], ['last_90', 'Last 90 days']];

export const TIER_COLORS = { platinum: '#1e1a12', gold: '#b8912a', silver: '#9c8f72', bronze: '#c8611b', dormant: '#d9cdb3' };
