// How closing an action is worded. Sales ideas are won or lost; alerts (a bounce, a stopped SIP, a redemption)
// are sorted or turn out to be nothing.
const ALERT_REASONS = {
  SIP_BOUNCE: ['The client paid the missed amount separately', 'The next debit went through', 'Bank or mandate issue fixed', 'Not a bounce: the money was received'],
  SIP_STOPPED: ['SIP restarted', 'Client moved the money to another SIP', 'Client stopped it on purpose'],
  BIG_REDEMPTION: ['Planned need: client informed us', 'Money reinvested with us', 'Client moved money elsewhere'],
};

export const isAlert = (o) => o.kind === 'alert';
export function words(o, status) {
  if (isAlert(o)) {
    if (status === 'converted') return { button: 'Sorted', title: 'Mark as sorted', ask: 'What happened?', toast: 'Marked sorted' };
    if (status === 'dismissed') return { button: 'Not an issue', title: 'Not an issue', ask: 'Why is this not an issue?', toast: 'Closed. Thanks for flagging it' };
    if (status === 'lost') return { button: 'Lost', title: 'Mark as lost', ask: 'What happened?', toast: 'Updated' };
  }
  if (status === 'converted') return { button: 'Won', title: 'Mark as converted', ask: 'What did the client do?', toast: 'Marked converted. The next NJ report will verify it', hint: 'Sangam checks the next NJ report and confirms the conversion automatically.' };
  if (status === 'lost') return { button: 'Lost', title: 'Mark as lost', ask: 'Reason', toast: 'Updated' };
  if (status === 'dismissed') return { button: '✕', title: 'Dismiss action', ask: 'Reason', toast: 'Updated' };
  return { button: 'Start', title: 'Start working', ask: 'Note', toast: 'Updated' };
}
export const quickReasons = (o, status) => (isAlert(o) && status !== 'lost' ? ALERT_REASONS[o.type] || [] : []);
