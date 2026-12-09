'use strict';
// What each SIP bounce reason means for the RM, and who should act. Shown on the SIP page and in the action.
module.exports = {
  actions: {
    'Low balance': { who: 'rm', step: 'WhatsApp a reminder 2 days before the next debit date and confirm funds.' },
    'STP source cancelled': { who: 'rm', step: 'The source fund for the STP ran out or was cancelled — review the STP and restart it.' },
    'Account blocked / frozen': { who: 'ops', step: 'Bank account is blocked — raise an ops ticket to update the bank mandate.' },
    'KYC / details': { who: 'ops', step: 'KYC or details mismatch — raise an ops ticket to fix KYC before the next debit.' },
    'Stopped by client': { who: 'rm', step: 'Client stopped the debit — call today to understand why and save the SIP.' },
    'Investment limit': { who: 'rm', step: 'Scheme limit reached — move the excess to another scheme.' },
    'Payment glitch': { who: 'rm', step: 'Temporary bank error — check the next debit goes through.' },
    Other: { who: 'rm', step: 'Check the reason with the client and the bank.' },
  },
  repeatPriorityMonths: 2,     // bounced in this many months → top priority
  bigSip: 10_000,              // an instalment this size or more → top priority
  followUpDays: 2,
  calendarDays: 7,
};
