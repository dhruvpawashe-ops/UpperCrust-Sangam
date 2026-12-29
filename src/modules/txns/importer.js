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

// Stored columns. row_key is the transaction's fingerprint, kept as bytes (hex in JS).
const COLS = `txn_date date, kind text, direction text, trxn_type text, investor_name text, investor_id uuid, owner_user_id uuid,
  folio text, scheme text, nav numeric, units numeric, amount numeric, exit_load numeric, tds numeric, row_key text`;
const NAMES = COLS.split(',').map((x) => x.trim().split(' ')[0]);
const SELECT = NAMES.map((n) => (n === 'row_key' ? `decode(x.row_key, 'hex')` : `x.${n}`)).join(', ');
// Kept small for a small database: a file has at most this many transactions (a quarter is about 36,000), only the
// transactions not already stored are kept for the preview, as compact rows, and they are saved in chunks.
const MAX_ROWS = 50000;
const CHUNK = 5000;
// Kept for the preview: what is stored, plus what matching needs (NJ code, family); the client is matched at commit.
const STAGED = [...NAMES.filter((n) => !['investor_id', 'owner_user_id'].includes(n)), 'partner', 'group_name'];
const pack = (r) => STAGED.map((n) => r[n] ?? null);
const unpack = (a) => Object.fromEntries(STAGED.map((n, i) => [n, a[i]]));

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
  if (!parsed.errors.length && parsed.rows.length > MAX_ROWS) {
    parsed.errors.push(`This file has ${parsed.rows.length.toLocaleString('en-IN')} transactions; Sangam takes up to ${MAX_ROWS.toLocaleString('en-IN')} at a time. Download it from NJ in 3-month pieces and load each.`);
  }
  if (parsed.errors.length) return { status: 'rejected', kind: 'txn_report', fileName, errors: parsed.errors, warnings: parsed.warnings, summary: {} };
  const rows = await matchClients(db, parsed.rows);
  const { rows: knownRows } = await db.query(
    `SELECT encode(row_key, 'hex') AS k FROM mf_txns WHERE row_key = ANY(SELECT decode(unnest($1::text[]), 'hex'))`, [rows.map((r) => r.row_key)]);
  const knownKeys = new Set(knownRows.map((r) => r.k));
  const known = [{ n: knownKeys.size }];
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
    [fileName, fileHash, parsed.side, parsed.from, parsed.to, JSON.stringify({ ...summary, warnings }),
     JSON.stringify(rows.filter((r) => !knownKeys.has(r.row_key)).map(pack)), ctx.actorId]);
  await audit(db, { ...ctx, action: 'txn_import_validated', entity: 'mf_txn_batch', entityId: b.id, after: { fileName, rows: rows.length } });
  return { ...b, kind: 'txn_report', fileName, summary, warnings, errors: [] };
}

async function commit(id, ctx) {
  return db.tx(async (c) => {
    const { rows: [b] } = await c.query('SELECT * FROM mf_txn_batches WHERE id = $1 FOR UPDATE', [id]);
    if (!b) throw notFound('Transaction report not found');
    if (b.status !== 'validated') throw conflict(`This transaction report is ${b.status}`);
    const staged = b.staged_rows || [];
    b.staged_rows = null;
    let inserted = 0;
    for (let i = 0; i < staged.length; i += CHUNK) {
      // Clients or RMs may have changed since the preview: match again, a chunk at a time.
      const part = await matchClients(c, staged.slice(i, i + CHUNK).map(unpack)); // eslint-disable-line no-await-in-loop
      const { rowCount } = await c.query( // eslint-disable-line no-await-in-loop
        `INSERT INTO mf_txns (batch_id, ${NAMES.join(', ')})
         SELECT $2, ${SELECT} FROM jsonb_to_recordset($1::jsonb) AS x(${COLS})
         ON CONFLICT (row_key) DO NOTHING`, [JSON.stringify(part), id]);
      inserted += rowCount;
    }
    const { rows: [chk] } = await c.query('SELECT count(*)::int AS n, coalesce(sum(amount), 0)::float AS amt FROM mf_txns WHERE batch_id = $1', [id]);
    if (chk.n !== inserted) throw new Error('Integrity check failed while saving transactions. Nothing was saved.');
    const kinds = await classify(c);
    const total = b.summary?.rows ?? staged.length;
    const stats = { inserted, skipped: total - inserted, amount: chk.amt, stpOut: kinds.stp, swp: kinds.swp };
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
