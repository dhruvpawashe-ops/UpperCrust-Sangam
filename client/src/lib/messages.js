// WhatsApp drafts written from the client's own numbers. The RM reads, edits if needed, and sends.
import { fc, pct } from './formatters';

const first = (name) => String(name || '').split(' ')[0];
const yrs = (d) => Math.max(1, Math.floor((Date.now() - new Date(d)) / 3.156e10));
// What a monthly SIP grows to, at a steady yearly return.
const fv = (monthly, years, rate = 12) => { const r = rate / 1200; const n = years * 12; return monthly * ((1 + r) ** n - 1) / r * (1 + r); };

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
  sipBounce: (c) => {
    const amt = fc(c.amount);
    if (c.reason_group === 'Low balance') return `Hi ${first(c.name)}, your SIP of ${amt} in ${c.scheme || 'your fund'} could not go through this month as the bank balance was low. Please keep the amount ready before the next date so your investing stays on track. Want me to help?`;
    if (c.reason_group === 'Stopped by client') return `Hi ${first(c.name)}, we noticed your SIP of ${amt} was stopped from the bank. Is everything okay? If you need to pause, we can do it properly so your plan is not disturbed. Can we talk for 5 minutes?`;
    if (c.reason_group === 'Account blocked / frozen' || c.reason_group === 'KYC / details') return `Hi ${first(c.name)}, your SIP of ${amt} could not go through because the bank flagged an account issue. Could you check with your bank, or share your updated bank details so we can fix the mandate?`;
    return `Hi ${first(c.name)}, your SIP of ${amt} in ${c.scheme || 'your fund'} did not go through this month. I'm checking it with the fund house — I'll update you shortly.`;
  },
  general: (c) => `Hi ${first(c.name)}, hope you're doing well. Your portfolio with us is ${fc(c.total_aum)}. I'd love to catch up on your plans — when is a good time to talk?`,
};

// wa.me opens WhatsApp with the text ready; without a number, the RM picks the contact.
export function waLink(mobile, text) {
  const digits = String(mobile || '').replace(/\D/g, '');
  const to = digits.length === 10 ? `91${digits}` : digits;
  return `https://wa.me/${to}?text=${encodeURIComponent(text)}`;
}
