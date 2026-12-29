'use strict';
// Loads the Processed Transaction Detail report: stage (parse, match, preview) → commit. A transaction already loaded
// from an earlier or overlapping file is skipped, so nothing is counted twice.
const crypto = require('crypto');
const db = require('../../db/pool');
const parser = require('./parser');
const { matchClients } = require('./match');
const { KINDS } = require('./kinds');
const { classify } = require('./classify');
const { audit } = require('../../lib/audit');
const { notFound, conflict } = require('../../lib/errors');

const COLS = `txn_date date, post_date date, kind text, direction text, trxn_type text, trxn_mode text, partner text, group_name text,
  investor_name text, investor_id uuid, owner_user_id uuid, folio text, scheme text, isin text, nav numeric, units numeric,
  amount numeric, exit_load numeric, tds numeric, row_key text`;
const NAMES = COLS.split(',').map((x) => x.trim().split(' ')[0]);

function tally(rows) {
  const by = {};
  for (const r of rows) {
    const k = (by[r.kind] ||= { kind: r.kind, label: KINDS[r.kind]?.label || r.kind, direction: r.direction, n: 0, amount: 0 });
    k.n += 1; k.amount += r.amount;
  }
  return Object.values(by).sort((a, b) => b.amount - a.amount);
}

async function stage({ buffer, fileName }, ctx) {
  // The same file may be loaded again (an earlier version of Sangam read only its first sheet): only the
  // transactions not yet stored are added.
  const fileHash = crypto.createHash('sha256').update(buffer).digest('hex');
  const { rows: dup } = await db.query(`SELECT id FROM mf_txn_batches WHERE file_hash = $1 AND status = 'committed' LIMIT 1`, [fileHash]);
  const parsed = parser.parse(buffer);
  if (parsed.errors.length) return { status: 'rejected', kind: 'txn_report', fileName, errors: parsed.errors, warnings: parsed.warnings, summary: {} };
  const rows = await matchClients(db, parsed.rows);
  const { rows: known } = await db.query('SELECT count(*)::int AS n FROM mf_txns WHERE row_key = ANY($1)', [rows.map((r) => r.row_key)]);
  const unmatched = rows.filter((r) => !r.matched);
  const summary = {
    report: 'txn_report', side: parsed.side, from: parsed.from, to: parsed.to, rows: rows.length,
    amountIn: rows.filter((r) => r.direction === 'in').reduce((a, r) => a + r.amount, 0),
    amountOut: rows.filter((r) => r.direction === 'out').reduce((a, r) => a + r.amount, 0),
    byKind: tally(rows), alreadyLoaded: known[0].n, matched: rows.length - unmatched.length, unmatched: unmatched.length,
    unmatchedNames: [...new Set(unmatched.map((r) => r.investor_name))].slice(0, 30),
  };
  const warnings = [...parsed.warnings];
  if (rows.some((r) => ['RED', 'SWO'].includes(r.trxn_type.toUpperCase()))) {
    warnings.push('NJ writes redemptions only as RED and SWO. When you commit, Sangam works out which are SWP instalments (clients with a live SWP) and which switch-outs are the out-leg of an STP.');
  }
  if (dup[0]) warnings.push('This file was loaded before. Only the transactions not already in Sangam will be added.');
  if (parsed.side === 'purchase') warnings.push('This file has the purchase side only (SIP, lumpsum, STP in, switch in). For redemptions, SWP and STP out, also download the redemption side of the same report from NJ and load it.');
  if (summary.alreadyLoaded) warnings.push(`${summary.alreadyLoaded} transaction(s) were in an earlier file. They will not be loaded again.`);
  if (unmatched.length) warnings.push(`${unmatched.length} transaction(s) could not be matched to a client by name. They are kept and counted under the RM their NJ code maps to.`);
  const { rows: [b] } = await db.query(
    `INSERT INTO mf_txn_batches (file_name, file_hash, side, period_from, period_to, status, summary, staged_rows, uploaded_by)
     VALUES ($1,$2,$3,$4,$5,'validated',$6,$7,$8) RETURNING id, status, uploaded_at`,
    [fileName, fileHash, parsed.side, parsed.from, parsed.to, JSON.stringify({ ...summary, warnings }), JSON.stringify(rows), ctx.actorId]);
  await audit(db, { ...ctx, action: 'txn_import_validated', entity: 'mf_txn_batch', entityId: b.id, after: { fileName, rows: rows.length } });
  return { ...b, kind: 'txn_report', fileName, summary, warnings, errors: [] };
}

async function commit(id, ctx) {
  return db.tx(async (c) => {
    const { rows: [b] } = await c.query('SELECT * FROM mf_txn_batches WHERE id = $1 FOR UPDATE', [id]);
    if (!b) throw notFound('Transaction report not found');
    if (b.status !== 'validated') throw conflict(`This transaction report is ${b.status}`);
    const rows = await matchClients(c, b.staged_rows);   // clients or RMs may have changed since the preview
    const { rows: ins } = await c.query(
      `INSERT INTO mf_txns (batch_id, ${NAMES.join(', ')})
       SELECT $2, ${NAMES.map((n) => `x.${n}`).join(', ')} FROM jsonb_to_recordset($1::jsonb) AS x(${COLS})
       ON CONFLICT (row_key) DO NOTHING RETURNING id`, [JSON.stringify(rows), id]);
    const { rows: [chk] } = await c.query('SELECT count(*)::int AS n, coalesce(sum(amount), 0)::float AS amt FROM mf_txns WHERE batch_id = $1', [id]);
    if (chk.n !== ins.length) throw new Error('Integrity check failed while saving transactions. Nothing was saved.');
    const kinds = await classify(c);
    const stats = { inserted: ins.length, skipped: rows.length - ins.length, amount: chk.amt, stpOut: kinds.stp, swp: kinds.swp };
    await c.query(`UPDATE mf_txn_batches SET status = 'committed', committed_at = now(), staged_rows = NULL,
                          summary = summary || jsonb_build_object('commit', $2::jsonb) WHERE id = $1`, [id, JSON.stringify(stats)]);
    await audit(c, { ...ctx, action: 'txn_import_committed', entity: 'mf_txn_batch', entityId: id, after: stats });
    return { id, ...stats };
  });
}

async function discard(id, ctx) {
  const { rowCount } = await db.query(`UPDATE mf_txn_batches SET status = 'discarded', staged_rows = NULL WHERE id = $1 AND status = 'validated'`, [id]);
  if (!rowCount) throw conflict('Only a report that is not yet loaded can be discarded');
  await audit(db, { ...ctx, action: 'txn_import_discarded', entity: 'mf_txn_batch', entityId: id });
}

// Undo a loaded file: its transactions go. Any file can be undone; rows other files also had were stored once, by the
// first file, so undoing a later file never removes them.
async function revert(id, ctx) {
  return db.tx(async (c) => {
    const { rows: [b] } = await c.query(`SELECT id FROM mf_txn_batches WHERE id = $1 AND status = 'committed' FOR UPDATE`, [id]);
    if (!b) throw conflict('Only a loaded report can be undone');
    const { rowCount } = await c.query('DELETE FROM mf_txns WHERE batch_id = $1', [id]);
    await classify(c);
    await c.query(`UPDATE mf_txn_batches SET status = 'reverted', reverted_at = now() WHERE id = $1`, [id]);
    await audit(c, { ...ctx, action: 'txn_import_reverted', entity: 'mf_txn_batch', entityId: id, after: { removed: rowCount } });
    return { reverted: id, removed: rowCount };
  });
}

async function list() {
  const { rows } = await db.query(
    `SELECT b.id, b.file_name, b.side, b.period_from, b.period_to, b.status, b.summary, b.uploaded_at, b.committed_at, u.full_name AS uploaded_by
       FROM mf_txn_batches b LEFT JOIN users u ON u.id = b.uploaded_by ORDER BY b.uploaded_at DESC LIMIT 50`);
  return rows;
}

module.exports = { stage, commit, discard, revert, list };
