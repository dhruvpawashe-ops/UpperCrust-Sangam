'use strict';
// Two-step import: stage (parse + validate + preview) → commit (single transaction).
// Nothing is ever deleted: every commit is a dated snapshot and the latest one can be reverted.
const crypto = require('crypto');
const db = require('../../db/pool');
const parser = require('./parser');
const matcher = require('./matcher');
const diff = require('./diff');
const engine = require('../opportunities/engine');
const rmlink = require('../org/rmlink');
const notify = require('../notifications/service');
const { METRICS } = require('./fields');
const { audit } = require('../../lib/audit');
const { norm } = require('../../lib/text');
const { badRequest, notFound, conflict } = require('../../lib/errors');

const IMPORT_LOCK = 7_301_001; // pg advisory lock id — serialises commits/reverts

async function latestCommitted(c = db) {
  const { rows } = await c.query(
    `SELECT id, as_on_date FROM import_batches WHERE status = 'committed' ORDER BY as_on_date DESC LIMIT 1`);
  return rows[0] || null;
}

async function stage({ buffer, fileName }, ctx) {
  const fileHash = crypto.createHash('sha256').update(buffer).digest('hex');
  const dup = await db.query(
    `SELECT id, as_on_date FROM import_batches WHERE file_hash = $1 AND status = 'committed'`, [fileHash]);
  if (dup.rows[0]) throw conflict(`This exact file was already imported (report date ${dup.rows[0].as_on_date})`);

  let parsed;
  try { parsed = parser.parse(buffer); }
  catch (e) { throw badRequest(e.message); }

  const errors = [...parsed.errors];
  const warnings = [...parsed.warnings];
  const latest = await latestCommitted();
  if (parsed.asOn && latest && parsed.asOn <= latest.as_on_date) {
    errors.push(`A report dated ${latest.as_on_date} is already loaded. Only newer reports can be imported `
      + '(revert the latest import first if it was wrong).');
  }

  const rows = parsed.rows || [];
  const summary = await buildPreview(rows, parsed);
  if (summary.unmappedCodes.length) {
    summary.unmappedCodes.forEach((u) => { u.house = rmlink.analyse(u.code).house; });
    const house = summary.unmappedCodes.filter((u) => u.house);
    const people = summary.unmappedCodes.length - house.length;
    warnings.push(`${summary.unmappedCodes.length} new Partner/Employee name(s) will be linked automatically on commit: `
      + `${people} to an RM login (matched by name, or created)${house.length ? `, ${house.length} kept as house account(s): ${house.map((u) => u.code).join(', ')}` : ''}.`);
  }
  if (summary.duplicateIdentities) {
    warnings.push(`${summary.duplicateIdentities} investor(s) share the same name and group with another row; `
      + 'they are kept separate and matched across reports by NJ start date.');
  }

  const status = errors.length ? 'rejected' : 'validated';
  const { rows: [batch] } = await db.query(
    `INSERT INTO import_batches (file_name, file_hash, as_on_date, fy, status, row_count, summary, warnings, errors,
                                 staged_rows, uploaded_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id, status, as_on_date, uploaded_at`,
    [fileName, fileHash, parsed.asOn || '1900-01-01', parsed.fy, status, rows.length, JSON.stringify(summary),
     JSON.stringify(warnings), JSON.stringify(errors.slice(0, 200)),
     status === 'validated' ? JSON.stringify(rows) : null, ctx.actorId]);
  await audit(db, { ...ctx, action: `import_${status}`, entity: 'import_batch', entityId: batch.id,
    after: { fileName, asOn: parsed.asOn, rows: rows.length, errors: errors.length } });
  return { ...batch, summary, warnings, errors };
}

async function buildPreview(rows, parsed) {
  const sum = (f) => rows.reduce((s, r) => s + (r[f] || 0), 0);
  const codes = new Map();
  for (const r of rows) {
    const c = codes.get(r.rm_key) || { code: r.rm_code, investors: 0, aum: 0 };
    c.investors += 1; c.aum += r.total_aum; codes.set(r.rm_key, c);
  }
  const { rows: mapped } = await db.query(
    'SELECT code FROM rm_codes WHERE (user_id IS NOT NULL OR is_house) AND code = ANY($1)', [[...codes.keys()]]);
  const mappedSet = new Set(mapped.map((m) => m.code));
  const { rows: [known] } = await db.query(
    'SELECT count(DISTINCT base_key)::int AS n FROM investors WHERE base_key = ANY($1)', [rows.map((r) => r.base_key)]);
  const keyCounts = rows.reduce((m, r) => m.set(r.base_key, (m.get(r.base_key) || 0) + 1), new Map());
  return {
    asOn: parsed.asOn, fy: parsed.fy, rows: rows.length,
    households: new Set(rows.map((r) => norm(r.group_name))).size,
    totalAum: sum('total_aum'), mfAum: sum('mf_aum'), liveSip: sum('live_sip'), netSalesFy: sum('net_sales_fy'),
    lumpsumGap: sum('lumpsum_gap'), sipGap: sum('sip_gap'),
    zeroAum: rows.filter((r) => r.mf_aum <= 0).length,
    knownInvestors: known.n, newInvestors: Math.max(0, keyCounts.size - known.n),
    duplicateIdentities: [...keyCounts.values()].filter((n) => n > 1).reduce((a, b) => a + b, 0),
    rmCodes: codes.size,
    unmappedCodes: [...codes.entries()].filter(([k]) => !mappedSet.has(k)).map(([, v]) => v),
    reconciliation: parsed.reconciliation || [],
  };
}

async function commit(batchId, ctx) {
  const result = await db.tx(async (c) => {
    await c.query('SELECT pg_advisory_xact_lock($1)', [IMPORT_LOCK]);
    const { rows: [batch] } = await c.query('SELECT * FROM import_batches WHERE id = $1 FOR UPDATE', [batchId]);
    if (!batch) throw notFound('Import not found');
    if (batch.status !== 'validated') throw conflict(`Import is ${batch.status}; only validated imports can be committed`);
    const latest = await latestCommitted(c);
    if (latest && batch.as_on_date <= latest.as_on_date) {
      throw conflict(`A report dated ${latest.as_on_date} is already loaded; this one is older or the same date`);
    }
    const rows = batch.staged_rows;
    const asOn = batch.as_on_date;

    // 1. RM codes (new codes are registered unmapped) → owner + branch lookup
    await c.query(
      `INSERT INTO rm_codes (code, display_code)
       SELECT DISTINCT ON (x.code) x.code, x.display FROM jsonb_to_recordset($1::jsonb) AS x(code text, display text)
       ON CONFLICT (code) DO NOTHING`,
      [JSON.stringify(rows.map((r) => ({ code: r.rm_key, display: r.rm_code })))]);
    const linking = await rmlink.autoLink(c);
    const { rows: codeRows } = await c.query(
      `SELECT r.code, r.user_id, u.branch_id FROM rm_codes r LEFT JOIN users u ON u.id = r.user_id`);
    const codeMap = new Map(codeRows.map((r) => [r.code, r]));

    // 2. Households
    const households = [...new Map(rows.map((r) => [norm(r.group_name), r.group_name])).entries()];
    await c.query(
      `INSERT INTO households (hkey, name) SELECT x.k, x.n FROM jsonb_to_recordset($1::jsonb) AS x(k text, n text)
       ON CONFLICT (hkey) DO NOTHING`, [JSON.stringify(households.map(([k, n]) => ({ k, n })))]);
    const { rows: hh } = await c.query('SELECT id, hkey FROM households WHERE hkey = ANY($1)', [households.map((h) => h[0])]);
    const hhMap = new Map(hh.map((h) => [h.hkey, h.id]));

    // 3. Match rows to existing investors (stable identity across reports)
    const { rows: existing } = await c.query(
      `SELECT * FROM investors WHERE base_key = ANY($1)`, [[...new Set(rows.map((r) => r.base_key))]]);
    const { rows: usedKeys } = await c.query('SELECT ident_key FROM investors WHERE base_key = ANY($1)',
      [[...new Set(rows.map((r) => r.base_key))]]);
    const matches = matcher.match(rows, existing, asOn, new Set(usedKeys.map((u) => u.ident_key)));

    // 4. Events by comparing against previous state (before we overwrite it)
    const prevById = new Map(existing.map((e) => [e.id, e]));
    const events = [];

    const inserts = []; const updates = [];
    for (const m of matches) {
      const r = m.row;
      const code = codeMap.get(r.rm_key) || {};
      const rec = {
        name: r.name, household_id: hhMap.get(norm(r.group_name)), rm_code: r.rm_key,
        owner_user_id: code.user_id || null, branch_id: code.branch_id || null, nj_start_date: m.njStart,
      };
      for (const f of METRICS) rec[f] = r[f] ?? null;
      if (m.investorId) {
        updates.push({ id: m.investorId, ...rec });
        events.push(...diff.events(prevById.get(m.investorId), r, m.investorId));
      } else {
        inserts.push({ base_key: r.base_key, ident_key: m.identKey, ...rec });
      }
    }

    const metricCols = METRICS.join(', ');
    const metricTypes = METRICS.map((f) => `${f} ${f.endsWith('_date') || f === 'xirr_as_on' ? 'date'
      : ['active_ewa', 'needs_with_gap'].includes(f) ? 'int' : 'numeric'}`).join(', ');

    if (inserts.length) {
      const { rows: ins } = await c.query(
        `INSERT INTO investors (base_key, ident_key, name, household_id, rm_code, owner_user_id, branch_id,
                                nj_start_date, first_seen_batch, last_seen_batch, in_latest_feed, ${metricCols})
         SELECT x.base_key, x.ident_key, x.name, x.household_id, x.rm_code, x.owner_user_id, x.branch_id,
                x.nj_start_date, $2, $2, true, ${METRICS.map((f) => `x.${f}`).join(', ')}
           FROM jsonb_to_recordset($1::jsonb) AS x(base_key text, ident_key text, name text, household_id uuid,
                rm_code text, owner_user_id uuid, branch_id int, nj_start_date date, ${metricTypes})
         RETURNING id`, [JSON.stringify(inserts), batchId]);
      // The very first report is the baseline: nobody in it is "new".
      if (latest) ins.forEach((i) => events.push({ investor_id: i.id, event_type: 'new_investor' }));
    }
    if (updates.length) {
      await c.query(
        `UPDATE investors i SET name = x.name, household_id = x.household_id, rm_code = x.rm_code,
                owner_user_id = x.owner_user_id, branch_id = x.branch_id,
                nj_start_date = COALESCE(i.nj_start_date, x.nj_start_date),
                last_seen_batch = $2, in_latest_feed = true, updated_at = now(),
                ${METRICS.map((f) => `${f} = x.${f}`).join(', ')}
           FROM jsonb_to_recordset($1::jsonb) AS x(id uuid, name text, household_id uuid, rm_code text,
                owner_user_id uuid, branch_id int, nj_start_date date, ${metricTypes})
          WHERE i.id = x.id`, [JSON.stringify(updates), batchId]);
    }
    // Ownership follows the NJ code: move open opportunities of investors whose RM changed.
    await c.query(
      `UPDATE opportunities o SET owner_user_id = i.owner_user_id, updated_at = now()
         FROM investors i WHERE o.investor_id = i.id AND o.status IN ('open','in_progress')
          AND o.owner_user_id IS DISTINCT FROM i.owner_user_id AND i.last_seen_batch = $1`, [batchId]);

    // 5. Investors missing from this report
    const { rows: dropped } = await c.query(
      `UPDATE investors SET in_latest_feed = false, updated_at = now()
        WHERE in_latest_feed AND (last_seen_batch IS DISTINCT FROM $1) RETURNING id`, [batchId]);
    dropped.forEach((d) => events.push({ investor_id: d.id, event_type: 'dropped_from_feed' }));

    // 6. Tier
    await c.query(
      `UPDATE investors SET tier = CASE WHEN total_aum >= 10000000 THEN 'platinum' WHEN total_aum >= 5000000 THEN 'gold'
              WHEN total_aum >= 1000000 THEN 'silver' WHEN total_aum > 0 THEN 'bronze' ELSE 'dormant' END
        WHERE last_seen_batch = $1`, [batchId]);

    // 7. Snapshot (immutable history)
    await c.query(
      `INSERT INTO investor_snapshots (batch_id, investor_id, as_on_date, rm_code, owner_user_id, ${metricCols})
       SELECT $1, id, $2, rm_code, owner_user_id, ${metricCols} FROM investors WHERE last_seen_batch = $1`,
      [batchId, asOn]);

    // 8. Events
    if (events.length) {
      await c.query(
        `INSERT INTO investor_events (investor_id, batch_id, event_type, old_value, new_value, amount)
         SELECT x.investor_id, $2, x.event_type, x.old_value, x.new_value, x.amount
           FROM jsonb_to_recordset($1::jsonb) AS x(investor_id uuid, event_type text, old_value text,
                new_value text, amount numeric)`, [JSON.stringify(events), batchId]);
    }

    // 9. Integrity check: snapshot totals must equal what we parsed, to the rupee.
    const { rows: [chk] } = await c.query(
      `SELECT count(*)::int AS n, coalesce(sum(total_aum),0) AS aum, coalesce(sum(live_sip),0) AS sip
         FROM investor_snapshots WHERE batch_id = $1`, [batchId]);
    const expAum = rows.reduce((s, r) => s + r.total_aum, 0);
    const expSip = rows.reduce((s, r) => s + r.live_sip, 0);
    if (chk.n !== rows.length || Math.abs(chk.aum - expAum) > 1 || Math.abs(chk.sip - expSip) > 1) {
      throw new Error(`Integrity check failed (rows ${chk.n}/${rows.length}, AUM ${chk.aum}/${expAum}). Nothing was saved.`);
    }

    // 10. Opportunity engine
    const opp = await engine.sync(c, { asOn, batchId, events });

    const stats = { investors: rows.length, created: inserts.length, updated: updates.length, rmLinking: linking,
      droppedFromFeed: dropped.length, events: events.length, opportunities: opp };
    await c.query(
      `UPDATE import_batches SET status = 'committed', committed_by = $2, committed_at = now(), staged_rows = NULL,
              summary = summary || jsonb_build_object('commit', $3::jsonb) WHERE id = $1`,
      [batchId, ctx.actorId, JSON.stringify(stats)]);
    await audit(c, { ...ctx, action: 'import_committed', entity: 'import_batch', entityId: batchId, after: stats });
    return { batchId, asOn, ...stats };
  });

  await notify.importDigest(result).catch((e) => console.error('[import] digest failed', e.message));
  return result;
}

async function discard(batchId, ctx) {
  const { rowCount } = await db.query(
    `UPDATE import_batches SET status = 'discarded', staged_rows = NULL WHERE id = $1 AND status = 'validated'`, [batchId]);
  if (!rowCount) throw conflict('Only validated (uncommitted) imports can be discarded');
  await audit(db, { ...ctx, action: 'import_discarded', entity: 'import_batch', entityId: batchId });
}

// Undo the most recent commit: restore previous snapshot as current state.
async function revert(batchId, ctx) {
  return db.tx(async (c) => {
    await c.query('SELECT pg_advisory_xact_lock($1)', [IMPORT_LOCK]);
    const latest = await latestCommitted(c);
    if (!latest || latest.id !== batchId) throw conflict('Only the most recent committed import can be reverted');
    const { rows: [prev] } = await c.query(
      `SELECT id FROM import_batches WHERE status = 'committed' AND id <> $1 ORDER BY as_on_date DESC LIMIT 1`, [batchId]);

    const metricSet = METRICS.map((f) => `${f} = s.${f}`).join(', ');
    if (prev) {
      await c.query(
        `UPDATE investors i SET ${metricSet}, rm_code = s.rm_code, last_seen_batch = $1, in_latest_feed = true,
                updated_at = now()
           FROM investor_snapshots s WHERE s.batch_id = $1 AND s.investor_id = i.id`, [prev.id]);
      await c.query(
        `UPDATE investors i SET owner_user_id = r.user_id, branch_id = u.branch_id
           FROM rm_codes r LEFT JOIN users u ON u.id = r.user_id
          WHERE i.rm_code = r.code AND i.last_seen_batch = $1`, [prev.id]);
    }
    await c.query(
      `UPDATE investors SET in_latest_feed = false, updated_at = now()
        WHERE ($1::uuid IS NULL OR last_seen_batch IS DISTINCT FROM $1)`, [prev?.id || null]);
    await c.query(
      `UPDATE investors SET tier = CASE WHEN total_aum >= 10000000 THEN 'platinum' WHEN total_aum >= 5000000 THEN 'gold'
              WHEN total_aum >= 1000000 THEN 'silver' WHEN total_aum > 0 THEN 'bronze' ELSE 'dormant' END`);

    // Opportunities: drop untouched ones this batch created, reopen ones it auto-closed.
    await c.query(
      `UPDATE opportunities SET status = 'expired', closed_at = now(), closed_reason = 'Import reverted',
              system_closed = true, updated_at = now()
        WHERE generated_batch = $1 AND source = 'engine' AND status = 'open' AND first_action_at IS NULL`, [batchId]);
    await c.query(
      `UPDATE opportunities SET status = CASE WHEN first_action_at IS NULL THEN 'open' ELSE 'in_progress' END,
              closed_at = NULL, closed_reason = NULL, system_closed = false, closed_batch = NULL, updated_at = now()
        WHERE closed_batch = $1`, [batchId]);

    await c.query('DELETE FROM investor_events WHERE batch_id = $1', [batchId]);
    await c.query('DELETE FROM investor_snapshots WHERE batch_id = $1', [batchId]);
    await c.query(
      `UPDATE import_batches SET status = 'reverted', reverted_by = $2, reverted_at = now() WHERE id = $1`,
      [batchId, ctx.actorId]);
    await audit(c, { ...ctx, action: 'import_reverted', entity: 'import_batch', entityId: batchId,
      after: { restoredTo: prev?.id || null } });
    return { reverted: batchId, restoredTo: prev?.id || null };
  });
}

async function list() {
  const { rows } = await db.query(
    `SELECT b.id, b.file_name, b.as_on_date, b.fy, b.status, b.row_count, b.summary, b.warnings, b.errors,
            b.uploaded_at, u.full_name AS uploaded_by, b.committed_at, cu.full_name AS committed_by, b.reverted_at
       FROM import_batches b LEFT JOIN users u ON u.id = b.uploaded_by LEFT JOIN users cu ON cu.id = b.committed_by
      ORDER BY b.uploaded_at DESC LIMIT 100`);
  return rows;
}

module.exports = { stage, commit, discard, revert, list, latestCommitted };
