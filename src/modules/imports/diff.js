'use strict';
// Derives business events by comparing an investor's previous state with the new report row.
const { events: CFG } = require('../../config/business');

// opts.skipFlows: the previous figures came from a different NJ report whose net-investment figure is defined
// differently (Business Insight goes negative, the Investor List stops at 0) — comparing them would invent flows.
function events(prev, next, investorId, opts = {}) {
  const out = [];
  const push = (event_type, old_value, new_value, amount) =>
    out.push({ investor_id: investorId, event_type, old_value: old_value == null ? null : String(old_value),
      new_value: new_value == null ? null : String(new_value), amount: amount ?? null });
  if (!prev) return out;

  if (!prev.in_latest_feed) push('returned_to_feed', null, null, null);
  if (prev.rm_code && prev.rm_code !== next.rm_key) push('rm_changed', prev.rm_code, next.rm_key, null);

  const ps = prev.live_sip || 0; const ns = next.live_sip || 0;
  if (ps <= 0 && ns > 0) push('sip_started', ps, ns, ns);
  else if (ps > 0 && ns <= 0) push('sip_stopped', ps, ns, ps);
  else if (ns - ps >= CFG.sipChangeMin) push('sip_increased', ps, ns, ns - ps);
  else if (ps - ns >= CFG.sipChangeMin) push('sip_reduced', ps, ns, ps - ns);

  const dInv = opts.skipFlows ? 0 : (next.net_investment || 0) - (prev.net_investment || 0);
  if (-dInv >= CFG.redemptionAlertMin) push('redemption', prev.net_investment, next.net_investment, -dInv);
  else if (dInv >= CFG.redemptionAlertMin) push('fresh_investment', prev.net_investment, next.net_investment, dInv);

  if ((prev.mf_aum || 0) > 0 && (next.mf_aum || 0) <= 0) push('aum_zero', prev.mf_aum, next.mf_aum, prev.mf_aum);
  if ((prev.mf_aum || 0) <= 0 && (next.mf_aum || 0) > 0) push('reactivated', prev.mf_aum, next.mf_aum, next.mf_aum);
  return out;
}

module.exports = { events };
