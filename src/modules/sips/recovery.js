'use strict';
// Bounces that were paid after all. NJ reports every failed debit, but clients often pay the missed instalment
// within days: NJ retries the debit, or the RM collects it as a one-time purchase in the same fund. Those are not
// bounces, and RMs should not be chased for them.
//  - A retry: a processed SIP instalment, same client, same fund, same amount, 1–15 days later.
//  - A make-up purchase: a processed one-time purchase (NJ's "Purchase(PIP)"), same client and fund, at least the bounced
//    amount, the same day or up to 15 days later.
// Each payment covers one bounce. Runs after every SIP report and every morning (a make-up can arrive in the next
// month's report).
const WINDOW_DAYS = 15;
const LOOKBACK_DAYS = 120;
const LUMPSUM = /\(PIP\)/i; // STPs and switches are scheduled moves, not the client paying

const sameClient = `((b.investor_id IS NOT NULL AND p.investor_id = b.investor_id)
   OR (b.investor_id IS NULL AND b.ucc IS NOT NULL AND p.ucc = b.ucc))`;

async function markRecovered(c) {
  const { rows } = await c.query(
    `SELECT b.id AS bounce, p.id AS paid, p.is_sip, (p.txn_date - b.txn_date) AS gap
       FROM sip_txns b JOIN sip_txns p
         ON ${sameClient} AND lower(p.scheme) = lower(b.scheme) AND p.status = 'processed' AND p.id <> b.id
        AND p.txn_date BETWEEN b.txn_date AND b.txn_date + ${WINDOW_DAYS}
        AND ((p.is_sip AND p.amount = b.amount AND p.txn_date > b.txn_date) OR (NOT p.is_sip AND p.trxn_type ~* '\\(PIP\\)' AND p.amount >= b.amount))
      WHERE b.is_sip AND b.status = 'cancelled' AND b.txn_date >= current_date - ${LOOKBACK_DAYS}
        AND NOT EXISTS (SELECT 1 FROM sip_txns u WHERE u.recovered_by = p.id)
      ORDER BY b.txn_date, b.id, gap, p.is_sip DESC, p.id`);
  const usedB = new Set(); const usedP = new Set(); const pairs = [];
  for (const r of rows) {
    if (usedB.has(r.bounce) || usedP.has(r.paid)) continue;
    usedB.add(r.bounce); usedP.add(r.paid); pairs.push(r);
  }
  if (pairs.length) {
    await c.query(
      `UPDATE sip_txns t SET status = 'recovered', recovered_by = x.paid, recovered_at = now()
         FROM jsonb_to_recordset($1::jsonb) AS x(bounce bigint, paid bigint) WHERE t.id = x.bounce`, [JSON.stringify(pairs)]);
  }
  return pairs.length;
}

// Close open bounce follow-ups that have nothing left to chase: every recent bounce was paid later, or the fund's
// next instalment has since gone through.
// Bounces still to sort out are looked for in the last 30 days of loaded SIP data, ending at the newest date any
// committed SIP report covers: the same window the Bounces page and Today show.
const WINDOW_DAYS_SHOWN = 30;
const WINDOW_SQL = `(max(period_to) - ${WINDOW_DAYS_SHOWN - 1})::date AS f, max(period_to) AS t
  FROM sip_batches WHERE status = 'committed'`;

async function closeSettled(c) {
  // A bounce still to sort out is one the Bounces page lists: in the latest SIP report's dates, within 60 days, and with
  // no later instalment of that fund that went through. A client with none left has nothing to follow up, whatever made
  // it so: a retry, a make-up purchase, the next instalment, or NJ correcting the bounce to processed.
  const { rows } = await c.query(
    `WITH per AS (SELECT ${WINDOW_SQL}),
     open AS (SELECT id, investor_id FROM opportunities WHERE type = 'SIP_BOUNCE' AND status IN ('open','in_progress')),
     left_ AS (
       SELECT o.id,
              count(b.id) FILTER (WHERE b.txn_date >= (SELECT f FROM per) AND NOT EXISTS (
                SELECT 1 FROM sip_txns n WHERE n.investor_id = b.investor_id AND lower(n.scheme) = lower(b.scheme)
                   AND n.is_sip AND n.status = 'processed' AND n.txn_date > b.txn_date))::int AS unpaid,
              count(b.id) FILTER (WHERE EXISTS (
                SELECT 1 FROM sip_txns n WHERE n.investor_id = b.investor_id AND lower(n.scheme) = lower(b.scheme)
                   AND n.is_sip AND n.status = 'processed' AND n.txn_date > b.txn_date))::int AS next_paid,
              EXISTS (SELECT 1 FROM sip_txns r WHERE r.investor_id = o.investor_id AND r.status = 'recovered'
                         AND r.txn_date >= current_date - 60) AS any_recovered
         FROM open o LEFT JOIN sip_txns b ON b.investor_id = o.investor_id AND b.is_sip AND b.status = 'cancelled'
              AND b.txn_date >= current_date - 60
        GROUP BY o.id, o.investor_id)
     UPDATE opportunities o SET status = 'converted', closed_at = now(), system_closed = true, updated_at = now(),
            closed_reason = CASE WHEN l.next_paid > 0 THEN 'The next instalment went through'
                                 WHEN l.any_recovered THEN 'The client paid the missed instalment'
                                 ELSE 'The latest NJ SIP report shows no bounce to sort out' END
       FROM left_ l WHERE o.id = l.id AND l.unpaid = 0 AND (SELECT f FROM per) IS NOT NULL
     RETURNING o.id`);
  return rows.length;
}

async function reconcile(c) {
  const recovered = await markRecovered(c);
  const closed = await closeSettled(c);
  return { recovered, closed };
}

// Undoing a report: bounces its transactions had paid count as bounces again until something else pays them.
async function unlink(c, batchId) {
  await c.query(
    `UPDATE sip_txns SET status = 'cancelled', recovered_by = NULL, recovered_at = NULL
      WHERE recovered_by IN (SELECT id FROM sip_txns WHERE batch_id = $1)`, [batchId]);
}

module.exports = { reconcile, markRecovered, closeSettled, unlink, WINDOW_DAYS, WINDOW_SQL };

// The same rule on a report's own rows, for the upload preview ("12 bounces were paid later").
function paidInFile(rows) {
  const day = (d) => Date.parse(`${d}T00:00:00Z`) / 86400e3;
  const who = (r) => r.investor_id || (r.ucc ? `u:${r.ucc}` : `n:${String(r.investor_name).toLowerCase()}`);
  const paid = rows.filter((r) => r.status === 'processed');
  const used = new Set(); let n = 0;
  for (const b of rows.filter((r) => r.is_sip && r.status === 'cancelled').sort((x, y) => (x.txn_date < y.txn_date ? -1 : 1))) {
    const hit = paid
      .filter((p) => !used.has(p) && who(p) === who(b) && String(p.scheme).toLowerCase() === String(b.scheme).toLowerCase())
      .map((p) => ({ p, gap: day(p.txn_date) - day(b.txn_date) }))
      .filter(({ p, gap }) => gap >= 0 && gap <= WINDOW_DAYS && (p.is_sip ? p.amount === b.amount && gap > 0 : LUMPSUM.test(p.trxn_type || '') && p.amount >= b.amount))
      .sort((x, y) => x.gap - y.gap || (y.p.is_sip - x.p.is_sip))[0];
    if (hit) { used.add(hit.p); n += 1; }
  }
  return n;
}

module.exports.paidInFile = paidInFile;
