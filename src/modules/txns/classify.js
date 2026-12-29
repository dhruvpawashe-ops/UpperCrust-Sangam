'use strict';
// NJ's redemption half writes only "RED" and "SWO": it doesn't say which redemptions are SWP instalments or which
// switch-outs are the out-leg of an STP. Work it out from what is stored, after every load or undo (both halves may
// come in different files, on different days):
//   SWO → STP out  when the same client has an STP-in of about the same amount within 5 days after it;
//         otherwise a switch out.
//   RED → SWP      when the client runs an SWP (NJ Investor List: live SWP count) and the amount is no more than
//                  their monthly SWP amount (+10% for NAV movement); otherwise a redemption.
// Types NJ already qualifies ("RED (SWP)", "SWO (STP)") are left as the parser read them.

async function classify(c) {
  await c.query(`UPDATE mf_txns SET kind = 'switch_out' WHERE upper(trxn_type) = 'SWO' AND kind <> 'switch_out'`);
  await c.query(`UPDATE mf_txns SET kind = 'redemption' WHERE upper(trxn_type) = 'RED' AND kind <> 'redemption'`);
  const { rowCount: stp } = await c.query(
    `UPDATE mf_txns o SET kind = 'stp_out'
      WHERE upper(o.trxn_type) = 'SWO' AND EXISTS (
        SELECT 1 FROM mf_txns i WHERE i.kind = 'stp_in' AND lower(i.investor_name) = lower(o.investor_name)
           AND i.txn_date BETWEEN o.txn_date AND o.txn_date + 5 AND abs(i.amount - o.amount) <= 0.03 * o.amount)`);
  const { rowCount: swp } = await c.query(
    `UPDATE mf_txns t SET kind = 'swp' FROM investors i
      WHERE upper(t.trxn_type) = 'RED' AND i.id = t.investor_id AND i.swp_count > 0 AND i.swp_amount > 0
        AND t.amount <= i.swp_amount * 1.1`);
  return { stp, swp };
}

module.exports = { classify };
