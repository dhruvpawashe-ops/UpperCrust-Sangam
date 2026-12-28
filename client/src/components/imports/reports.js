// The NJ reports, in the order to upload them each month.
import { ArrowLeftRight, ClipboardList, FileBarChart, Repeat } from 'lucide-react';

export const REPORTS = [
  { key: 'list', step: 1, label: 'Investor List', icon: ClipboardList, file: 'investorlist_….xlsx',
    what: 'The master client list: every investor, their RM, AUM, live SIP, contact details and birthdays. Everything else in Sangam is built on it.' },
  { key: 'sip', step: 2, label: 'SIP report', icon: Repeat, file: 'sipbounce_….xls',
    what: 'Last month’s SIP debits: which went through and which bounced, with the reason. Feeds the SIP pages and creates bounce calls for RMs.' },
  { key: 'bi', step: 3, label: 'Business Insight', icon: FileBarChart, file: 'BusinessInsightReport-FinancialYearWise_….xls',
    what: 'A cross-check. Sangam compares it with the Investor List and shows every RM, SIP or AUM difference. It changes nothing.' },
  { key: 'txn', step: 4, label: 'Transactions', icon: ArrowLeftRight, file: '…_Processed_Transaction_Detail_Report_….xls',
    what: 'NJ’s Processed Transaction Detail report. Load both halves, purchases and redemptions, for the same dates: they feed the Transactions page with STP, SWP, redemptions and switches.' },
];

// Which tab an uploaded batch belongs to.
export const kindOf = (b) => (b.kind === 'sip_report' ? 'sip' : b.kind === 'txn_report' ? 'txn' : b.source === 'nj_investor_list' ? 'list' : 'bi');
export const reportOf = (k) => REPORTS.find((r) => r.key === k);
