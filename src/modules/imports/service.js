'use strict';
// Two-step import: stage (parse + validate + preview) → commit (single transaction).
// Nothing is ever deleted: every commit is a dated snapshot and the latest one can be reverted.
// Two client reports feed the same client book: the Business Insight report and the fuller Investor List.
// Once an Investor List is loaded it is the master — it has every Business Insight field and more clients.
const crypto = require('crypto');
const db = require('../../db/pool');
const parser = require('./parser');
const investorList = require('./investorList');
const { crossCheck } = require('./crossCheck');
const { detect } = require('./detect');
const piiCrypto = require('../../lib/crypto');
const matcher = require('./matcher');
const diff = require('./diff');
const engine = require('../opportunities/engine');
const rmlink = require('../org/rmlink');
const notify = require('../notifications/service');
const milestones = require('../milestones/service');
const { METRICS } = require('./fields');
const { audit } = require('../../lib/audit');
const { norm } = require('../../lib/text');
const { badRequest, notFound, conflict } = require('../../lib/errors');

const IMPORT_LOCK = 7_301_001; // pg advisory lock id — serialises commits/reverts

const SOURCE = { business_insight: 'nj_business_insight', investor_list: 'nj_investor_list' };
const EXTRAS = investorList.EXTRA_FIELDS;

async function latestCommitted(c = db) {
  const { rows } = await c.query(
    `SELECT id, as_on_date, source FROM import_batches WHERE status = 'committed' ORDER BY as_on_date DESC, committed_at DESC LIMIT 1`);
  return rows[0] || null;
}
// Reports must move forward in time. One exception: the first Investor List may carry the same date as the
// Business Insight report already loaded (both downloaded the same day) — it replaces it as the master.
function tooOld(asOn, latest, isList) {
  if (!latest || !asOn) return false;
  if (asOn < latest.as_on_date) return true;
  return asOn === latest.as_on_date && !(isList && latest.source !== SOURCE.investor_list);
}
async function hasInvestorList(c = db) {
  const { rows } = await c.query(`SELECT 1 FROM import_batches WHERE status = 'committed' AND source = $1 LIMIT 1`, [SOURCE.investor_list]);
  return rows.length > 0;
}

async function stage({ buffer, fileName }, ctx) {
  let type;
  try { type = detect(buffer); } catch (e) { throw badRequest(e.message); }
  if (type === 'sip_report' || type === 'txn_report') return { delegate: type };
  if (!type) throw badRequest('Not a recognised NJ report. Upload the Investor List, the Business Insight report, the SIP report or the Processed Transaction Detail report.');
  const fileHash = crypto.createHash('sha256').update(buffer).digest('hex');
  const dup = await db.query(
    `SELECT id, as_on_date FROM import_batches WHERE file_hash = $1 AND status IN ('committed', 'checked')`, [fileHash]);
  if (dup.rows[0]) throw conflict(`This exact file was already imported (report date ${dup.rows[0].as_on_date})`);

  let parsed;
  try { parsed = type === 'investor_list' ? investorList.parse(buffer, fileName) : parser.parse(buffer); }
  catch (e) { throw badRequest(e.message); }

  const errors = [...parsed.errors];
  const warnings = [...parsed.warnings];
  // With the Investor List as master, a Business Insight upload becomes a cross-check: compared, never loaded.
  if (type === 'business_insight' && await hasInvestorList() && !errors.length) {
    const summary = await crossCheck(parsed.rows || [], parsed.asOn);
    const { rows: [batch] } = await db.query(
      `INSERT INTO import_batches (file_name, file_hash, as_on_date, fy, status, row_count, summary, warnings, errors, uploaded_by, source)
       VALUES ($1,$2,$3,$4,'checked',$5,$6,'[]','[]',$7,$8) RETURNING id, status, as_on_date, uploaded_at, source`,
      [fileName, fileHash, parsed.asOn || '1900-01-01', parsed.fy, (parsed.rows || []).length, JSON.stringify(summary), ctx.actorId, SOURCE[type]]);
    await audit(db, { ...ctx, action: 'import_checked', entity: 'import_batch', entityId: batch.id,
      after: { fileName, asOn: parsed.asOn, sipDiff: summary.sipDiff, rmDiff: summary.rmDiff, missing: summary.missing } });
    return { ...batch, summary, warnings: [], errors: [] };
  }
  const latest = await latestCommitted();
  if (tooOld(parsed.asOn, latest, type === 'investor_list')) {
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
                                 staged_rows, uploaded_by, source)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id, status, as_on_date, uploaded_at, source`,
    [fileName, fileHash, parsed.asOn || '1900-01-01', parsed.fy, status, rows.length, JSON.stringify(summary),
     JSON.stringify(warnings), JSON.stringify(errors.slice(0, 200)),
     status === 'validated' ? JSON.stringify(rows) : null, ctx.actorId, SOURCE[type]]);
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
  // The Investor List carries UCCs: a client already known by UCC counts as known even if their name changed.
  const uccs = rows.flatMap((r) => r.ucc || []);
  const { rows: [byUcc] } = uccs.length
    ? await db.query('SELECT count(*)::int AS n FROM investors WHERE ucc && $1::text[]', [uccs]) : { rows: [{ n: 0 }] };
  return {
    report: rows[0] && rows[0].ucc !== undefined ? 'investor_list' : 'business_insight',
    asOn: parsed.asOn, fy: parsed.fy, rows: rows.length,
    withPan: rows.filter((r) => r.pan).length, withMobile: rows.filter((r) => r.mobile).length,
    households: new Set(rows.map((r) => norm(r.group_name))).size,
    totalAum: sum('total_aum'), mfAum: sum('mf_aum'), liveSip: sum('live_sip'), netSalesFy: sum('net_sales_fy'),
    lumpsumGap: sum('lumpsum_gap'), sipGap: sum('sip_gap'),
    zeroAum: rows.filter((r) => r.mf_aum <= 0).length,
    knownInvestors: Math.max(known.n, byUcc.n), newInvestors: Math.max(0, keyCounts.size - Math.max(known.n, byUcc.n)),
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
    if (tooOld(batch.as_on_date, latest, batch.source === SOURCE.investor_list)) {
      throw conflict(`A report dated ${latest.as_on_date} is already loaded; this one is older or the same date`);
    }
    const rows = batch.staged_rows;
    const asOn = batch.as_on_date;
    const isList = batch.source === SOURCE.investor_list;
    // First Investor List after Business Insight reports: the list is the new baseline. Clients that were only
    // missing from the FY-wise report are not "new", and flows are not compared across the two definitions.
    const switching = isList && latest && latest.source !== SOURCE.investor_list;
    // Same-day Business Insight steps aside for the list (one committed report per date).
    if (switching && latest.as_on_date === batch.as_on_date) {
      await c.query(`UPDATE import_batches SET status = 'superseded', superseded_by = $2 WHERE id = $1`, [latest.id, batchId]);
    }
    if (!isList && await hasInvestorList(c)) throw conflict('The Investor List is the main client report now; Business Insight uploads are not needed.');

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

    // 3. Match rows to existing investors (stable identity across reports).
    //    NJ's client code (UCC) is matched first — it survives a renamed family group; then name + group.
    const byUcc = new Map();
    const uccMatched = [];
    if (isList) {
      const { rows: known } = await c.query(
        `SELECT id, ident_key, ucc FROM investors WHERE ucc && $1::text[]`, [[...new Set(rows.flatMap((r) => r.ucc))]]);
      for (const k of known) for (const u of k.ucc) byUcc.set(u, k);
    }
    const taken = new Set();
    const rest = [];
    for (const r of rows) {
      const hit = (r.ucc || []).map((u) => byUcc.get(u)).find((k) => k && !taken.has(k.id));
      if (hit) { taken.add(hit.id); uccMatched.push({ row: r, investorId: hit.id, identKey: hit.ident_key, njStart: matcher.impliedStart(asOn, r.nj_age_years) }); }
      else rest.push(r);
    }
    const { rows: existingAll } = await c.query(
      `SELECT * FROM investors WHERE base_key = ANY($1)`, [[...new Set(rest.map((r) => r.base_key))]]);
    const existing = existingAll.filter((e) => !taken.has(e.id));
    const { rows: usedKeys } = await c.query('SELECT ident_key FROM investors WHERE base_key = ANY($1)',
      [[...new Set(rows.map((r) => r.base_key))]]);
    const matches = [...uccMatched, ...matcher.match(rest, existing, asOn, new Set(usedKeys.map((u) => u.ident_key)))];
    const { rows: prevRows } = await c.query('SELECT * FROM investors WHERE id = ANY($1)', [matches.filter((m) => m.investorId).map((m) => m.investorId)]);

    // 4. Events by comparing against previous state (before we overwrite it)
    const prevById = new Map(prevRows.map((e) => [e.id, e]));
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
      if (isList) for (const f of EXTRAS) rec[f] = r[f] ?? null;
      if (m.investorId) {
        updates.push({ id: m.investorId, ...rec });
        events.push(...diff.events(prevById.get(m.investorId), r, m.investorId, { skipFlows: switching }));
      } else {
        inserts.push({ base_key: r.base_key, ident_key: m.identKey, ...rec });
      }
    }

    const FIELDS_IN = isList ? [...METRICS, ...EXTRAS] : METRICS;
    const metricCols = FIELDS_IN.join(', ');
    const metricTypes = FIELDS_IN.map((f) => `${f} ${f.endsWith('_date') || f === 'xirr_as_on' ? 'date'
      : ['active_ewa', 'needs_with_gap'].includes(f) ? 'int' : 'numeric'}`).join(', ');

    if (inserts.length) {
      const { rows: ins } = await c.query(
        `INSERT INTO investors (base_key, ident_key, name, household_id, rm_code, owner_user_id, branch_id,
                                nj_start_date, first_seen_batch, last_seen_batch, in_latest_feed, ${metricCols})
         SELECT x.base_key, x.ident_key, x.name, x.household_id, x.rm_code, x.owner_user_id, x.branch_id,
                x.nj_start_date, $2, $2, true, ${FIELDS_IN.map((f) => `x.${f}`).join(', ')}
           FROM jsonb_to_recordset($1::jsonb) AS x(base_key text, ident_key text, name text, household_id uuid,
                rm_code text, owner_user_id uuid, branch_id int, nj_start_date date, ${metricTypes})
         RETURNING id`, [JSON.stringify(inserts), batchId]);
      // The very first report is the baseline: nobody in it is "new".
      if (latest && !switching) ins.forEach((i) => events.push({ investor_id: i.id, event_type: 'new_investor' }));
    }
    if (updates.length) {
      await c.query(
        `UPDATE investors i SET name = x.name, household_id = x.household_id, rm_code = x.rm_code,
                owner_user_id = CASE WHEN i.owner_override IS NOT NULL THEN i.owner_user_id ELSE x.owner_user_id END,
                branch_id = CASE WHEN i.owner_override IS NOT NULL THEN i.branch_id ELSE x.branch_id END,
                nj_start_date = COALESCE(i.nj_start_date, x.nj_start_date),
                last_seen_batch = $2, in_latest_feed = true, updated_at = now(),
                ${FIELDS_IN.map((f) => `${f} = x.${f}`).join(', ')}
           FROM jsonb_to_recordset($1::jsonb) AS x(id uuid, name text, household_id uuid, rm_code text,
                owner_user_id uuid, branch_id int, nj_start_date date, ${metricTypes})
          WHERE i.id = x.id`, [JSON.stringify(updates), batchId]);
    }
    // Identity from the Investor List: NJ codes, gender and tax status always follow the report; PAN, mobile and
    // birthday fill only what the RM has not entered (an RM's own correction is never overwritten).
    if (isList) await applyIdentity(c, matches, inserts, batchId);

    // Ownership follows the NJ code: move open opportunities of investors whose RM changed.
    await c.query(
      `UPDATE opportunities o SET owner_user_id = i.owner_user_id, updated_at = now()
         FROM investors i WHERE o.investor_id = i.id AND o.status IN ('open','in_progress')
          AND o.owner_user_id IS DISTINCT FROM i.owner_user_id AND i.last_seen_batch = $1`, [batchId]);

    // 5. Investors missing from this report
    const { rows: dropped } = isList || !(await hasInvestorList(c)) ? await c.query(
      `UPDATE investors SET in_latest_feed = false, updated_at = now()
        WHERE in_latest_feed AND (last_seen_batch IS DISTINCT FROM $1) RETURNING id`, [batchId]) : { rows: [] };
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
    // Business Insight has none of the Investor List extras: clear any left from an earlier list so nothing stale shows.
    if (!isList) await c.query(`UPDATE investors SET ${EXTRAS.map((f) => `${f} = NULL`).join(', ')} WHERE last_seen_batch = $1`, [batchId]);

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
      matchedByUcc: uccMatched.length,
      droppedFromFeed: dropped.length, events: events.length, opportunities: opp };
    await c.query(
      `UPDATE import_batches SET status = 'committed', committed_by = $2, committed_at = now(), staged_rows = NULL,
              summary = summary || jsonb_build_object('commit', $3::jsonb) WHERE id = $1`,
      [batchId, ctx.actorId, JSON.stringify(stats)]);
    await audit(c, { ...ctx, action: 'import_committed', entity: 'import_batch', entityId: batchId, after: stats });
    return { batchId, asOn, ...stats };
  });

  await notify.importDigest(result).catch((e) => console.error('[import] digest failed', e.message));
  // Milestones never block an upload: a failure here is logged and the upload stands.
  result.milestones = await milestones.afterNjCommit(batchId).catch((e) => { console.error('[import] milestones failed', e.message); return null; });
  return result;
}

async function applyIdentity(c, matches, inserts, batchId) {
  const { rows: ids } = await c.query('SELECT id, ident_key FROM investors WHERE last_seen_batch = $1', [batchId]);
  const idByKey = new Map(ids.map((r) => [r.ident_key, r.id]));
  const recs = matches.map((m) => {
    const id = m.investorId || idByKey.get(m.identKey);
    const r = m.row;
    return id && {
      id, ucc: r.ucc || [], gender: r.gender, tax_status: r.tax_status, nj_tags: r.tags, age_years: r.age_years,
      dob: r.dob, anniversary: r.anniversary,
      pan_enc: r.pan ? piiCrypto.encrypt(r.pan) : null, pan_last4: r.pan ? r.pan.slice(-4) : null,
      mobile_enc: r.mobile ? piiCrypto.encrypt(r.mobile) : null,
    };
  }).filter(Boolean);
  void inserts;
  // A UCC moves to the row that now carries it (NJ re-codes are rare but possible).
  await c.query(`UPDATE investors SET ucc = '{}' WHERE ucc && $1::text[] AND NOT (id = ANY($2))`,
    [[...new Set(recs.flatMap((r) => r.ucc))], recs.map((r) => r.id)]);
  await c.query(
    `UPDATE investors i SET ucc = x.ucc, gender = x.gender, tax_status = x.tax_status, nj_tags = x.nj_tags,
            age_years = COALESCE(x.age_years, i.age_years),
            dob = COALESCE(i.dob, x.dob), anniversary = COALESCE(i.anniversary, x.anniversary),
            pan_enc = COALESCE(i.pan_enc, x.pan_enc), pan_last4 = COALESCE(i.pan_last4, x.pan_last4),
            mobile_enc = COALESCE(i.mobile_enc, x.mobile_enc)
       FROM jsonb_to_recordset($1::jsonb) AS x(id uuid, ucc text[], gender text, tax_status text, nj_tags text, age_years int,
            dob date, anniversary date, pan_enc text, pan_last4 text, mobile_enc text)
      WHERE i.id = x.id`, [JSON.stringify(recs)]);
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
    const { rows: [prevOther] } = await c.query(
      `SELECT id FROM import_batches WHERE status = 'committed' AND id <> $1 ORDER BY as_on_date DESC, committed_at DESC LIMIT 1`, [batchId]);

    // A Business Insight batch this list set aside comes back as the current report.
    await c.query(`UPDATE import_batches SET status = 'reverted', reverted_by = $2, reverted_at = now() WHERE id = $1`, [batchId, ctx.actorId]);
    const { rows: [back] } = await c.query(
      `UPDATE import_batches SET status = 'committed', superseded_by = NULL WHERE superseded_by = $1 AND status = 'superseded' RETURNING id`, [batchId]);
    const prev = back || prevOther;

    const metricSet = [...METRICS, ...EXTRAS].map((f) => `${f} = s.${f}`).join(', ');
    if (prev) {
      await c.query(
        `UPDATE investors i SET ${metricSet}, rm_code = s.rm_code, last_seen_batch = $1, in_latest_feed = true,
                updated_at = now()
           FROM investor_snapshots s WHERE s.batch_id = $1 AND s.investor_id = i.id`, [prev.id]);
      await c.query(
        `UPDATE investors i SET owner_user_id = r.user_id, branch_id = u.branch_id
           FROM rm_codes r LEFT JOIN users u ON u.id = r.user_id
          WHERE i.rm_code = r.code AND i.last_seen_batch = $1 AND i.owner_override IS NULL`, [prev.id]);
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

    await milestones.undo(c, `nj:${batchId}`);
    await c.query('DELETE FROM investor_events WHERE batch_id = $1', [batchId]);
    await c.query('DELETE FROM investor_snapshots WHERE batch_id = $1', [batchId]);
    await audit(c, { ...ctx, action: 'import_reverted', entity: 'import_batch', entityId: batchId,
      after: { restoredTo: prev?.id || null } });
    return { reverted: batchId, restoredTo: prev?.id || null };
  });
}

async function list() {
  const { rows } = await db.query(
    `SELECT b.id, b.file_name, b.as_on_date, b.fy, b.status, b.row_count, b.summary, b.warnings, b.errors,
            b.uploaded_at, u.full_name AS uploaded_by, b.source, b.committed_at, cu.full_name AS committed_by, b.reverted_at
       FROM import_batches b LEFT JOIN users u ON u.id = b.uploaded_by LEFT JOIN users cu ON cu.id = b.committed_by
      ORDER BY b.uploaded_at DESC LIMIT 100`);
  return rows;
}

module.exports = { stage, commit, discard, revert, list, latestCommitted };
