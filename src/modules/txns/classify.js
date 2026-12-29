'use strict';
// NJ's redemption half writes only "RED" and "SWO": it doesn't say which redemptions are SWP instalments or which
// switch-outs are the out-leg of an STP. Work it out from what is stored, after every load or undo (both halves may
// come in different files, on different days):
//   SWO → STP out  when the same client has an STP-in of about the same amount within 5 days after it;
//         otherwise a switch out.
//   RED → SWP      when the client runs an SWP (NJ Investor List: live SWP count) and the amount is no more than
//                  their monthly SWP amount (+10% for NAV movement); otherwise a redemption.
// Types NJ already qualifies ("RED (SWP)", "SWO (STP)") are left as the parser read them.

// One pass that changes only rows whose kind is different, so reloading never rewrites rows for nothing.
async function classify(c) {
  const { rows } = await c.query(
    `WITH k AS (
       SELECT o.id, o.kind AS was,
              CASE WHEN upper(o.trxn_type) = 'SWO' THEN
                     CASE WHEN EXISTS (SELECT 1 FROM mf_txns i WHERE i.kind = 'stp_in' AND lower(i.investor_name) = lower(o.investor_name)
                                         AND i.txn_date BETWEEN o.txn_date AND o.txn_date + 5 AND abs(i.amount - o.amount) <= 0.03 * o.amount)
                          THEN 'stp_out' ELSE 'switch_out' END
                   ELSE CASE WHEN v.swp_count > 0 AND v.swp_amount > 0 AND o.amount <= v.swp_amount * 1.1 THEN 'swp' ELSE 'redemption' END
              END AS kind
         FROM mf_txns o LEFT JOIN investors v ON v.id = o.investor_id
        WHERE upper(o.trxn_type) IN ('RED', 'SWO'))
     UPDATE mf_txns t SET kind = k.kind FROM k WHERE t.id = k.id AND t.kind <> k.kind RETURNING t.kind`);
  const { rows: [n] } = await c.query(
    `SELECT count(*) FILTER (WHERE kind = 'stp_out' AND upper(trxn_type) = 'SWO')::int AS stp,
            count(*) FILTER (WHERE kind = 'swp' AND upper(trxn_type) = 'RED')::int AS swp, $1::int AS changed FROM mf_txns`, [rows.length]);
  return n;
}

module.exports = { classify };
