'use strict';
// Loads the monthly SIP transaction report: stage (parse + match + preview) → commit. Each NJ transaction id is
// stored once, so overlapping monthly reports never double count. Every bounce becomes an action for the client's RM.
const crypto = require('crypto');
const db = require('../../db/pool');
const parser = require('./parser');
const S = require('../../config/sips');
const { audit } = require('../../lib/audit');
const { notFound, conflict } = require('../../lib/errors');
const { todayIST, addDays } = require('../../lib/dates');
const { norm } = require('../../lib/text');
const milestones = require('../milestones/service');
const recovery = require('./recovery');

const day = (d) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const inr = (n) => (n >= 1e5 ? `₹${(n / 1e5).toFixed(2)} L` : `₹${Math.round(n).toLocaleString('en-IN')}`);

// UCC first (NJ's client code); a name is used only when exactly one current client has it.
async function matchClients(c, rows) {
  const uccs = [...new Set(rows.map((r) => r.ucc).filter(Boolean))];
  const { rows: byU } = await c.query(
    `SELECT id, owner_user_id, u FROM investors, unnest(ucc) AS u WHERE ucc && $1::text[]`, [uccs]);
  const uMap = new Map(byU.map((r) => [r.u, r]));
  const names = [...new Set(rows.map((r) => norm(r.investor_name)))];
  const { rows: byN } = await c.query(
    `SELECT lower(name) AS n, min(id::text)::uuid AS id, min(owner_user_id::text)::uuid AS owner_user_id, count(*)::int AS k
       FROM investors WHERE in_latest_feed AND lower(name) = ANY($1) GROUP BY lower(name)`, [names]);
  const nMap = new Map(byN.filter((r) => r.k === 1).map((r) => [r.n, r]));
  return rows.map((r) => {
    const hit = (r.ucc && uMap.get(r.ucc)) || nMap.get(norm(r.investor_name));
    return { ...r, investor_id: hit?.id || null, owner_user_id: hit?.owner_user_id || null, matched_by: r.ucc && uMap.get(r.ucc) ? 'ucc' : hit ? 'name' : null };
  });
}

async function stage({ buffer, fileName }, ctx) {
  const fileHash = crypto.createHash('sha256').update(buffer).digest('hex');
  const { rows: dup } = await db.query(`SELECT id FROM sip_batches WHERE file_hash = $1 AND status = 'committed'`, [fileHash]);
  if (dup[0]) throw conflict('This exact SIP report was already loaded');
  const parsed = parser.parse(buffer);
  const rows = parsed.errors.length ? [] : await matchClients(db, parsed.rows);
  const { rows: known } = await db.query('SELECT nj_trxn_id FROM sip_txns WHERE nj_trxn_id = ANY($1)', [rows.map((r) => r.nj_trxn_id)]);
  const sips = rows.filter((r) => r.is_sip);
  const bounced = sips.filter((r) => r.status === 'cancelled');
  const unmatched = rows.filter((r) => !r.investor_id);
  const paidLater = recovery.paidInFile(rows);
  const summary = {
    report: 'sip_report', paidLater, from: parsed.from, to: parsed.to, rows: rows.length, sipInstalments: sips.length,
    sipAmount: sips.reduce((a, r) => a + r.amount, 0), bounced: bounced.length, bouncedAmount: bounced.reduce((a, r) => a + r.amount, 0),
    alreadyLoaded: known.length, matchedByUcc: rows.filter((r) => r.matched_by === 'ucc').length,
    matchedByName: rows.filter((r) => r.matched_by === 'name').length, unmatched: unmatched.length,
    unmatchedNames: [...new Set(unmatched.map((r) => r.investor_name))].slice(0, 30),
    byReason: Object.entries(bounced.reduce((m, r) => ({ ...m, [r.reason_group]: (m[r.reason_group] || 0) + 1 }), {})),
  };
  const warnings = [...parsed.warnings];
  if (paidLater) warnings.push(`${paidLater} bounce${paidLater === 1 ? ' was' : 's were'} paid within ${recovery.WINDOW_DAYS} days (NJ retried the debit, or the client paid the same fund separately). They won't be counted as bounces or sent to RMs.`);
  if (known.length) warnings.push(`${known.length} transaction(s) were in an earlier report. They are not loaded again; any that NJ now shows as processed are updated.`);
  if (unmatched.length) warnings.push(`${unmatched.length} transaction(s) could not be matched to a client (no UCC or name match). They are kept and show as unassigned.`);
  const status = parsed.errors.length ? 'rejected' : 'validated';
  if (status === 'rejected') return { status, kind: 'sip_report', fileName, errors: parsed.errors, warnings, summary };
  const { rows: [b] } = await db.query(
    `INSERT INTO sip_batches (file_name, file_hash, period_from, period_to, status, summary, staged_rows, uploaded_by)
     VALUES ($1,$2,$3,$4,'validated',$5,$6,$7) RETURNING id, status, uploaded_at`,
    [fileName, fileHash, parsed.from, parsed.to, JSON.stringify({ ...summary, warnings }), JSON.stringify(rows), ctx.actorId]);
  await audit(db, { ...ctx, action: 'sip_import_validated', entity: 'sip_batch', entityId: b.id, after: { fileName, rows: rows.length } });
  return { ...b, kind: 'sip_report', summary, warnings, errors: [] };
}

async function commit(id, ctx) {
  return db.tx(async (c) => {
    const { rows: [b] } = await c.query('SELECT * FROM sip_batches WHERE id = $1 FOR UPDATE', [id]);
    if (!b) throw notFound('SIP report not found');
    if (b.status !== 'validated') throw conflict(`This SIP report is ${b.status}`);
    // Re-match at commit: RMs or UCCs may have changed since the preview.
    const rows = await matchClients(c, b.staged_rows);
    const { rows: ins } = await c.query(
      `INSERT INTO sip_txns (batch_id, nj_trxn_id, txn_date, exec_date, trxn_type, is_sip, payment_mode, investor_name, ucc,
                             investor_id, owner_user_id, scheme, frequency, amount, bank, status, reason, reason_group)
       SELECT $2, x.nj_trxn_id, x.txn_date, x.exec_date, x.trxn_type, x.is_sip, x.payment_mode, x.investor_name, x.ucc,
              x.investor_id, x.owner_user_id, x.scheme, x.frequency, x.amount, x.bank, x.status, x.reason, x.reason_group
         FROM jsonb_to_recordset($1::jsonb) AS x(nj_trxn_id text, txn_date date, exec_date date, trxn_type text, is_sip boolean,
              payment_mode text, investor_name text, ucc text, investor_id uuid, owner_user_id uuid, scheme text, frequency text,
              amount numeric, bank text, status text, reason text, reason_group text)
       ON CONFLICT (nj_trxn_id) DO NOTHING RETURNING id`, [JSON.stringify(rows), id]);
    // A debit an earlier report showed as failed that NJ now shows as processed (same transaction number) went through.
    const nowDone = rows.filter((r) => r.status === 'processed').map((r) => r.nj_trxn_id);
    const { rowCount: corrected } = await c.query(
      `UPDATE sip_txns SET status = 'processed', reason = NULL, reason_group = NULL WHERE nj_trxn_id = ANY($1) AND status = 'cancelled'`, [nowDone]);
    // Counted as loaded from here on, so the bounce window below includes this file's dates.
    await c.query(`UPDATE sip_batches SET status = 'committed', committed_at = now() WHERE id = $1`, [id]);
    // Bounces paid soon after (a retry, or a make-up purchase) are not bounces; settle those before raising actions.
    const recovered = await recovery.markRecovered(c);
    const actions = await bounceActions(c, id);
    actions.settled = await recovery.closeSettled(c);
    actions.recovered = recovered;
    actions.corrected = corrected;
    // Integrity: what we stored must add up to what the file said (less the already-loaded ones).
    const { rows: [chk] } = await c.query(`SELECT count(*)::int AS n, coalesce(sum(amount),0) AS amt FROM sip_txns WHERE batch_id = $1`, [id]);
    if (chk.n !== ins.length) throw new Error('Integrity check failed while saving SIP transactions. Nothing was saved.');
    const stats = { inserted: ins.length, skipped: rows.length - ins.length, amount: Number(chk.amt), actions };
    await c.query(`UPDATE sip_batches SET status = 'committed', committed_at = now(), staged_rows = NULL,
                          summary = summary || jsonb_build_object('commit', $2::jsonb) WHERE id = $1`, [id, JSON.stringify(stats)]);
    await audit(c, { ...ctx, action: 'sip_import_committed', entity: 'sip_batch', entityId: id, after: stats });
    return { id, ...stats };
  });
}

// One open "SIP bounced" action per client: new bounces refresh it; it stays until the RM closes it.
// Only bounces in the window the Bounces page shows (the last 30 days of loaded data) raise or refresh one, so
// loading old months (history) never brings back follow-ups for bounces long gone.
async function bounceActions(c, batchId) {
  const { rows } = await c.query(
    `WITH per AS (SELECT ${recovery.WINDOW_SQL}),
     b AS (
       SELECT t.investor_id, i.owner_user_id, sum(t.amount) AS amount, count(*)::int AS n, max(t.txn_date) AS last_date,
              string_agg(DISTINCT t.scheme, ', ') AS schemes, mode() WITHIN GROUP (ORDER BY t.reason_group) AS reason_group,
              max(t.amount) AS biggest
         FROM sip_txns t JOIN investors i ON i.id = t.investor_id
        WHERE t.batch_id = $1 AND t.is_sip AND t.status = 'cancelled' AND t.txn_date >= (SELECT f FROM per)
        GROUP BY t.investor_id, i.owner_user_id)
     SELECT b.*, (SELECT count(DISTINCT date_trunc('month', x.txn_date))::int FROM sip_txns x
                   WHERE x.investor_id = b.investor_id AND x.is_sip AND x.status = 'cancelled') AS months
       FROM b`, [batchId]);
  if (!rows.length) return { created: 0, refreshed: 0 };
  const due = addDays(todayIST(), S.followUpDays);
  const recs = rows.map((r) => {
    const act = S.actions[r.reason_group] || S.actions.Other;
    const repeat = r.months >= S.repeatPriorityMonths;
    return {
      investor_id: r.investor_id, owner_user_id: r.owner_user_id, potential_value: Math.round(Number(r.amount) * 12),
      priority: repeat || Number(r.biggest) >= S.bigSip ? 1 : 2, due_date: due,
      title: `SIP bounced: ${inr(Number(r.amount))} · ${r.reason_group}${repeat ? ` · ${r.months} months` : ''}`,
      detail: `${r.n} instalment${r.n > 1 ? 's' : ''} failed (last on ${day(r.last_date)}): ${r.schemes}. ${act.step} If the client has already paid it, tap Sorted.`,
    };
  });
  const { rows: open } = await c.query(
    `SELECT id, investor_id FROM opportunities WHERE type = 'SIP_BOUNCE' AND status IN ('open','in_progress') AND investor_id = ANY($1)`,
    [recs.map((r) => r.investor_id)]);
  const openBy = new Map(open.map((o) => [o.investor_id, o.id]));
  const upd = recs.filter((r) => openBy.has(r.investor_id)).map((r) => ({ ...r, id: openBy.get(r.investor_id) }));
  const add = recs.filter((r) => !openBy.has(r.investor_id));
  if (upd.length) {
    await c.query(
      `UPDATE opportunities o SET title = x.title, detail = x.detail, potential_value = x.potential_value, priority = x.priority,
              due_date = x.due_date, owner_user_id = x.owner_user_id, updated_at = now()
         FROM jsonb_to_recordset($1::jsonb) AS x(id uuid, title text, detail text, potential_value numeric, priority smallint,
              due_date date, owner_user_id uuid) WHERE o.id = x.id`, [JSON.stringify(upd)]);
  }
  if (add.length) {
    await c.query(
      `INSERT INTO opportunities (investor_id, type, kind, title, detail, potential_value, priority, owner_user_id, persistent,
                                  due_date, source, source_ref)
       SELECT x.investor_id, 'SIP_BOUNCE', 'alert', x.title, x.detail, x.potential_value, x.priority, x.owner_user_id, true,
              x.due_date, 'sip_report', $2
         FROM jsonb_to_recordset($1::jsonb) AS x(investor_id uuid, title text, detail text, potential_value numeric,
              priority smallint, owner_user_id uuid, due_date date)`, [JSON.stringify(add), `sip:${batchId}`]);
  }
  return { created: add.length, refreshed: upd.length };
}

async function discard(id, ctx) {
  const { rowCount } = await db.query(`UPDATE sip_batches SET status = 'discarded', staged_rows = NULL WHERE id = $1 AND status = 'validated'`, [id]);
  if (!rowCount) throw conflict('Only a report that is not yet loaded can be discarded');
  await audit(db, { ...ctx, action: 'sip_import_discarded', entity: 'sip_batch', entityId: id });
}

// Undo the latest SIP report: its transactions go, and bounce actions it raised that nobody touched expire.
async function revert(id, ctx) {
  return db.tx(async (c) => {
    const { rows: [latest] } = await c.query(`SELECT id FROM sip_batches WHERE status = 'committed' ORDER BY committed_at DESC LIMIT 1`);
    if (!latest || latest.id !== id) throw conflict('Only the most recent SIP report can be reverted');
    await recovery.unlink(c, id);
    await c.query('DELETE FROM sip_txns WHERE batch_id = $1', [id]);
    await milestones.undo(c, `sip:${id}`);
    await c.query(
      `UPDATE opportunities SET status = 'expired', closed_at = now(), closed_reason = 'SIP report reverted', system_closed = true, updated_at = now()
        WHERE source_ref = $1 AND status = 'open' AND first_action_at IS NULL`, [`sip:${id}`]);
    await c.query(`UPDATE sip_batches SET status = 'reverted', reverted_at = now() WHERE id = $1`, [id]);
    await audit(c, { ...ctx, action: 'sip_import_reverted', entity: 'sip_batch', entityId: id });
    return { reverted: id };
  });
}

async function list() {
  const { rows } = await db.query(
    `SELECT b.id, b.file_name, b.period_from, b.period_to, b.status, b.summary, b.uploaded_at, b.committed_at, u.full_name AS uploaded_by
       FROM sip_batches b LEFT JOIN users u ON u.id = b.uploaded_by ORDER BY b.uploaded_at DESC LIMIT 50`);
  return rows;
}

module.exports = { stage, commit, discard, revert, list };
