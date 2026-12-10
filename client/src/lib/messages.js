// WhatsApp drafts written from the client's own numbers. The RM reads, edits if needed, and sends.
import { fc, pct } from './formatters';

// First name, written properly even when NJ has it in capitals: "PARTH HEMANT" → "Parth".
const first = (name) => { const f = String(name || '').trim().split(/\s+/)[0] || ''; return f.charAt(0).toUpperCase() + f.slice(1).toLowerCase(); };
const yrs = (d) => Math.max(1, Math.floor((Date.now() - new Date(d)) / 3.156e10));
// What a monthly SIP grows to, at a steady yearly return.
const fv = (monthly, years, rate = 12) => { const r = rate / 1200; const n = years * 12; return monthly * ((1 + r) ** n - 1) / r * (1 + r); };

// Fund names as a client would say them: "DSP Large & Mid Cap Fund - Gr" → "DSP Large & Mid Cap".
export const shortFund = (n) => String(n || '').replace(/\s*[-–]\s*(Reg(ular)?|Dir(ect)?)?\s*(Plan)?\s*[-–]?\s*(Gr(owth)?|IDCW.*|Div.*)\s*$/i, '')
  .replace(/\s+(Fund|Scheme)\s*$/i, '').replace(/\s+Fund\s*-?\s*$/i, '').trim();
const many = (c) => (c.funds?.length || 0) > 1;
// One fund: "Your SIP of ₹2,000 in X". Several: "Your 5 SIPs (₹8,000 in all)", then each fund and amount on its own line.
function bouncedFunds(c) {
  const funds = c.funds?.length ? c.funds : [{ scheme: c.scheme || (c.schemes || '').split(', ')[0], amount: c.amount }];
  if (funds.length === 1) return { lead: `Your SIP of ${fc(funds[0].amount)}${funds[0].scheme ? ` in ${shortFund(funds[0].scheme)}` : ''}`, list: '' };
  return { lead: `Your ${funds.length} SIPs (${fc(c.amount)} in all)`,
    list: `\n\n${funds.map((f) => `• ${shortFund(f.scheme)} – ${fc(f.amount)}`).join('\n')}` };
}
const onDate = (d) => (d ? ` on ${new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}` : '');
const sign = (c) => `\n\nWarm regards,\n${c.rm_name ? `${first(c.rm_name)}, ` : ''}UpperCrust Wealth`;

export const DRAFTS = {
  stepup: (c, s) => {
    const add = Math.round((c.live_sip * (s?.stepUpPct || 10)) / 100 / 100) * 100;
    return `Hi ${first(c.name)}, your SIP of ${fc(c.live_sip)} completes ${yrs(c.latest_sip_date)} year${yrs(c.latest_sip_date) > 1 ? 's' : ''} this month — well done on staying invested. `
      + `Adding just ${fc(add)} a month could build about ${fc(fv(add, 10))} more over 10 years. Shall I set up the step-up for you?`;
  },
  pms: (c) => `Hi ${first(c.name)}, your mutual fund portfolio is now ${fc(c.mf_aum)}. At this size, a portfolio managed by our own fund team can add focus and direct ownership of quality companies. `
    + 'Could we take 20 minutes this week to walk you through our PMS strategies?',
  family: (c) => `Hi ${first(c.name)}, we look after your family's investments and noticed ${c.issue === 'Zero balance' ? "you don't have an active investment with us yet" : "you don't have a SIP running yet"}. `
    + 'Even a small monthly SIP in your own name builds a lot over time. Shall I share a couple of options?',
  mix: (c) => (c.issue === 'All equity'
    ? `Hi ${first(c.name)}, your portfolio of ${fc(c.mf_aum)} is ${pct(c.equity_pct, 0)} in equity. It has done well — a good time to review whether some should move to safer debt funds for stability. Can we discuss this week?`
    : `Hi ${first(c.name)}, most of your ${fc(c.mf_aum)} portfolio is in debt. If your goals are a few years away, adding some equity can help it grow faster. Can we discuss this week?`),
  loss: (c) => `Hi ${first(c.name)}, I was reviewing your portfolio. Markets go through phases, and staying invested has always rewarded patience. `
    + "I'd like to walk you through where you stand and what we expect — when is a good time to talk?",
  due: (c) => (c.event === 'Matures'
    ? `Hi ${first(c.client)}, your ${c.product.toLowerCase()}${c.provider ? ` with ${c.provider}` : ''} of ${fc(c.current_value || c.invested)} matures soon. Let's plan where to put it next so it keeps working for you. When can we talk?`
    : `Hi ${first(c.client)}, a reminder that your ${c.plan || c.product}${c.provider ? ` (${c.provider})` : ''} premium${c.premium ? ` of ${fc(c.premium)}` : ''} is due soon. Let me know if you'd like any help with it.`),
  birthday: (c) => `Happy birthday, ${first(c.name)}! Wishing you a wonderful year ahead, full of health and happiness. Warm regards from all of us at UpperCrust Wealth.`,
  minor: (c) => `Hi, ${first(c.name)} turns 18 on ${new Date(c.adult_on).toLocaleDateString('en-IN', { day: 'numeric', month: 'long' })}. `
    + 'Their investments will need to move from minor to adult status: fresh KYC, their own bank account and new SIP mandates. Shall we plan this together so nothing stops?',
  // A friendly, specific note for each bounce reason: what happened, which funds, what to do next.
  sipBounce: (c) => {
    const { lead, list } = bouncedFunds(c);
    const were = many(c) ? 'were' : 'was';
    const head = `Hi ${first(c.name)}, hope you're doing well.\n\n${lead} ${were} not debited${onDate(c.last_date)}`;
    const bank = c.bank ? ` in your ${c.bank} account` : '';
    const body = {
      'Low balance': `${head} as the bank balance was a little short.${list}\n\nEvery missed instalment is a month of compounding lost, so please keep ${fc(c.amount)}${bank} before the next SIP date and it will go through as usual.`,
      'Stopped by client': `${head} because the debit was stopped at the bank.${list}\n\nIf you'd like to pause or change the amount, I can do that properly so your plan and its history stay intact. Can we speak for five minutes today?`,
      'Account blocked / frozen': `${head} because the bank has put a hold on the account.${list}\n\nCould you check with your bank? If you'd prefer, share another account and I'll move the SIP mandate to it so nothing is missed.`,
      'KYC / details': `${head} because a KYC detail needs updating.${list}\n\nIt's a quick fix — I'll send you what's needed so it's sorted before the next instalment.`,
      'Investment limit': `${head} because the fund has a cap on new investments right now.${list}\n\nI'd suggest moving this amount into a similar fund so your investing doesn't pause. Shall I share the options?`,
      'STP source cancelled': `${head} because the transfer from your source fund has ended.${list}\n\nLet's review the STP and set up the next leg so the plan stays on track.`,
      'Payment glitch': `${head} due to a temporary bank error — nothing from your side.${list}\n\nThe next instalment should go through normally; I'll keep an eye on it for you.`,
    }[c.reason_group] || `${head}.${list}\n\nI'm checking the exact reason with the bank and the fund house and will update you shortly. If you've recently changed your bank or mandate, just let me know and I'll set it right.`;
    return body + sign(c);
  },
  general: (c) => `Hi ${first(c.name)}, hope you're doing well. Your portfolio with us is ${fc(c.total_aum)}. I'd love to catch up on your plans — when is a good time to talk?`,
};

// wa.me opens WhatsApp with the text ready; without a number, the RM picks the contact.
export function waLink(mobile, text) {
  const digits = String(mobile || '').replace(/\D/g, '');
  const to = digits.length === 10 ? `91${digits}` : digits;
  return `https://wa.me/${to}?text=${encodeURIComponent(text)}`;
}
