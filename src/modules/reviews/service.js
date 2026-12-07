'use strict';
// Quarterly review meetings: every client met at least once a quarter, with a structured
// questionnaire and a yes/no product checklist that feeds cross-selling.
const db = require('../../db/pool');
const activities = require('../activities/service');
const { assertInvestorAccess } = require('../investors/access');
const { scopeOf, scopeFilter } = require('../../middleware/rbac');
const { notify } = require('../notifications/service');
const { audit } = require('../../lib/audit');
const { badRequest, notFound } = require('../../lib/errors');
const { todayIST, addDays, fyQuarter, quarterFromCode } = require('../../lib/dates');
const RULES = require('../../config/business').reviews;

async function config({ includeInactive = false } = {}) {
  const [q, p] = await Promise.all([
    db.query('SELECT * FROM review_questions WHERE $1 OR is_active ORDER BY sort, id', [includeInactive]),
    db.query('SELECT * FROM products WHERE $1 OR is_active ORDER BY sort, code', [includeInactive]),
  ]);
  return { questions: q.rows, products: p.rows };
}

// Validates answers against the live questionnaire; unknown codes are dropped.
function cleanAnswers(questions, raw = {}) {
  const out = {};
  for (const q of questions) {
    let v = raw[q.code];
    const empty = v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length);
    if (empty) {
      if (q.required) throw badRequest(`Please answer: "${q.prompt}"`);
      continue;
    }
    switch (q.kind) {
      case 'text': case 'textarea':
        v = String(v).trim();
        if (v.length > 5000) throw badRequest(`Answer too long: "${q.prompt}"`);
        if (q.required && v.length < 3) throw badRequest(`Please answer: "${q.prompt}"`);
        break;
      case 'select':
        if (!q.options.includes(v)) throw badRequest(`Invalid choice for "${q.prompt}"`);
        break;
      case 'multiselect':
        if (!Array.isArray(v) || v.some((x) => !q.options.includes(x))) throw badRequest(`Invalid choice for "${q.prompt}"`);
        break;
      case 'rating':
        v = Number(v);
        if (!Number.isInteger(v) || v < 1 || v > 5) throw badRequest(`"${q.prompt}" must be 1 to 5`);
        break;
      case 'amount':
        v = Number(v);
        if (!Number.isFinite(v) || v < 0 || v > 1e12) throw badRequest(`"${q.prompt}" must be a positive amount`);
        break;
      case 'yesno':
        if (typeof v !== 'boolean') throw badRequest(`"${q.prompt}" must be yes or no`);
        break;
      case 'date':
        if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) throw badRequest(`"${q.prompt}" must be a date`);
        break;
      default: break;
    }
    out[q.code] = v;
  }
  return out;
}

async function syncCrossSell(c, investor, products, userId) {
  const { rows: names } = await c.query('SELECT code, name FROM products');
  const nameOf = Object.fromEntries(names.map((n) => [n.code, n.name]));
  for (const p of products) {
    const type = `XSELL_${p.code}`;
    if (!p.holds && p.interested) {
      await c.query(
        `INSERT INTO opportunities (investor_id, type, kind, title, detail, priority, owner_user_id, source, persistent, due_date)
         VALUES ($1,$2,'sales',$3,$4,2,$5,'engine',true,$6)
         ON CONFLICT (investor_id, type) WHERE status IN ('open','in_progress') DO NOTHING`,
        [investor.id, type, `Interested in ${nameOf[p.code]}`, 'Client showed interest at the quarterly review. Share a proposal.',
         investor.owner_user_id || userId, addDays(todayIST(), 7)]);
    } else {
      await c.query(
        `UPDATE opportunities SET status = $3, closed_at = now(), closed_by = $4, system_closed = true, updated_at = now(),
                closed_reason = CASE WHEN $3 = 'converted' THEN 'Client now holds it (quarterly review)' ELSE 'Client no longer interested (quarterly review)' END
          WHERE investor_id = $1 AND type = $2 AND status IN ('open','in_progress')`,
        [investor.id, type, p.holds ? 'converted' : 'dismissed', userId]);
    }
  }
}

async function create(user, d, ctx) {
  const { questions, products: catalog } = await config();
  const answers = cleanAnswers(questions, d.answers);
  const today = todayIST();
  if (d.meetingDate > today) throw badRequest('Meeting date cannot be in the future');
  if (d.meetingDate < addDays(today, -RULES.maxBackdateDays)) {
    throw badRequest(`Reviews must be logged within ${RULES.maxBackdateDays} days of the meeting`);
  }
  if (d.nextMeeting && d.nextMeeting <= d.meetingDate) throw badRequest('Next meeting must be after this one');

  const active = new Set(catalog.map((p) => p.code));
  const given = new Map((d.products || []).filter((p) => active.has(p.code)).map((p) => [p.code, p]));
  const missing = catalog.filter((p) => !given.has(p.code));
  if (missing.length) throw badRequest(`Mark Yes or No for every product (missing: ${missing.map((m) => m.name).join(', ')})`);
  const products = [...given.values()].map((p) => ({ code: p.code, holds: !!p.holds, interested: !p.holds && !!p.interested }));

  const quarter = fyQuarter(d.meetingDate).code;
  const result = await db.tx(async (c) => {
    const inv = await assertInvestorAccess(user, d.investorId, c);
    const { rows: [full] } = await c.query('SELECT id, name, household_id, owner_user_id FROM investors WHERE id = $1', [inv.id]);

    // Family members covered by the same meeting must belong to the same family.
    let covered = [full.id];
    if (d.familyCovered?.length) {
      const { rows } = await c.query(
        'SELECT id FROM investors WHERE id = ANY($1) AND household_id = $2 AND id <> $3', [d.familyCovered, full.household_id, full.id]);
      if (rows.length !== new Set(d.familyCovered.filter((x) => x !== full.id)).size) throw badRequest('Family members must be from the same family');
      covered = covered.concat(rows.map((r) => r.id));
    }

    const summary = String(answers.discussion || 'Quarterly review').slice(0, 190);
    const { activity } = await activities.createInTx(c, user, {
      type: 'review', investorId: full.id, subject: `Quarterly review ${quarter}`, notes: summary,
      outcome: 'completed', occurredAt: `${d.meetingDate}T12:00:00+05:30`,
      amountCommitted: answers.fresh_money ?? undefined,
    }, ctx);

    const { rows: [rev] } = await c.query(
      `INSERT INTO quarterly_reviews (investor_id, household_id, rm_user_id, quarter, meeting_date, mode, location, duration_min,
                                      answers, satisfaction, fresh_investment, next_meeting, activity_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING *`,
      [full.id, full.household_id, user.id, quarter, d.meetingDate, d.mode, d.location || null, d.durationMin || null,
       JSON.stringify(answers), answers.satisfaction ?? null, answers.fresh_money ?? null, d.nextMeeting || null, activity.id]);

    await c.query(
      `INSERT INTO review_coverage (review_id, investor_id, quarter, meeting_date)
       SELECT $1, unnest($2::uuid[]), $3, $4`, [rev.id, covered, quarter, d.meetingDate]);
    // Covered family members count as reviewed and contacted too.
    await c.query(
      `UPDATE investors SET last_review_at = GREATEST(coalesce(last_review_at, $2::timestamptz), $2::timestamptz),
              last_contacted_at = GREATEST(coalesce(last_contacted_at, $2::timestamptz), $2::timestamptz)
        WHERE id = ANY($1)`, [covered, `${d.meetingDate}T12:00:00+05:30`]);
    await c.query(
      `UPDATE opportunities SET status = 'converted', closed_at = now(), closed_by = $2, closed_reason = 'Quarterly review held',
              first_action_at = COALESCE(first_action_at, now()), updated_at = now()
        WHERE investor_id = ANY($1) AND type = 'REVIEW_DUE' AND status IN ('open','in_progress')`, [covered, user.id]);

    await c.query(
      `INSERT INTO review_products (review_id, product_code, holds, interested)
       SELECT $1, x.code, x.holds, x.interested FROM jsonb_to_recordset($2::jsonb) AS x(code text, holds boolean, interested boolean)`,
      [rev.id, JSON.stringify(products)]);
    await c.query(
      `INSERT INTO investor_products (investor_id, product_code, holds, interested, as_of, source_review, updated_by)
       SELECT $1, x.code, x.holds, x.interested, $3, $4, $5 FROM jsonb_to_recordset($2::jsonb) AS x(code text, holds boolean, interested boolean)
       ON CONFLICT (investor_id, product_code) DO UPDATE SET holds = EXCLUDED.holds, interested = EXCLUDED.interested,
         as_of = EXCLUDED.as_of, source_review = EXCLUDED.source_review, updated_by = EXCLUDED.updated_by, updated_at = now()
       WHERE investor_products.as_of <= EXCLUDED.as_of`,
      [full.id, JSON.stringify(products), d.meetingDate, rev.id, user.id]);
    await syncCrossSell(c, full, products, user.id);

    if (d.nextMeeting) {
      await c.query(
        `INSERT INTO tasks (title, due_at, assigned_to, created_by, investor_id, priority)
         VALUES ($1, $2, $3, $3, $4, 'medium')`,
        [`Next review meeting: ${full.name}`, `${d.nextMeeting}T10:00:00+05:30`, full.owner_user_id || user.id, full.id]);
    }

    // Escalate unhappy clients and complaints to the RM's manager.
    const { rows: [mgr] } = await c.query('SELECT manager_id FROM users WHERE id = $1', [user.id]);
    const unhappy = answers.satisfaction && answers.satisfaction <= RULES.unhappyAtOrBelow;
    if (mgr?.manager_id && (unhappy || answers.concerns)) {
      await notify(c, { userId: mgr.manager_id, type: 'review', link: `#/reviews/${rev.id}`,
        title: `${unhappy ? 'Unhappy client' : 'Client raised a concern'}: ${full.name}`,
        body: `${user.full_name}'s review${unhappy ? ` — satisfaction ${answers.satisfaction}/5` : ''}${answers.concerns ? ` — "${String(answers.concerns).slice(0, 100)}"` : ''}` });
    }

    await audit(c, { ...ctx, action: 'create', entity: 'quarterly_review', entityId: rev.id,
      after: { investor: full.id, quarter, covered: covered.length, mode: d.mode } });
    return { review: rev, covered: covered.length, raiseTicket: !!answers.concerns };
  });
  return result;
}

const LIST_COLS = `r.id, r.quarter, r.meeting_date, r.mode, r.satisfaction, r.fresh_investment, r.verification, r.verified_at,
  r.verification_note, r.created_at, r.investor_id, i.name AS investor, i.tier, i.total_aum, u.full_name AS rm_name, r.rm_user_id,
  (SELECT count(*) FROM review_coverage rc WHERE rc.review_id = r.id)::int AS covered`;

function visibility(user, params) {
  const scope = scopeFilter(user, params, { ownerCol: 'i.owner_user_id', branchCol: 'i.branch_id' });
  if (scopeOf(user) === 'all') return scope;
  params.push(user.id);
  return `(${scope} OR r.rm_user_id = $${params.length})`;
}

async function list(user, f) {
  const params = [];
  const w = [visibility(user, params)];
  if (f.quarter) { params.push(f.quarter); w.push(`r.quarter = $${params.length}`); }
  if (f.rmId) { params.push(f.rmId); w.push(`r.rm_user_id = $${params.length}`); }
  if (f.verification) { params.push(f.verification); w.push(`r.verification = $${params.length}`); }
  if (f.investorId) { params.push(f.investorId); w.push(`r.investor_id = $${params.length}`); }
  const { rows } = await db.query(
    `SELECT ${LIST_COLS} FROM quarterly_reviews r JOIN investors i ON i.id = r.investor_id JOIN users u ON u.id = r.rm_user_id
      WHERE ${w.join(' AND ')} ORDER BY r.meeting_date DESC, r.created_at DESC LIMIT 500`, params);
  return rows;
}

async function get(user, id) {
  const params = [id];
  const { rows: [r] } = await db.query(
    `SELECT r.*, i.name AS investor, i.tier, u.full_name AS rm_name, vu.full_name AS verified_by_name
       FROM quarterly_reviews r JOIN investors i ON i.id = r.investor_id JOIN users u ON u.id = r.rm_user_id
       LEFT JOIN users vu ON vu.id = r.verified_by
      WHERE r.id = $1 AND ${visibility(user, params)}`, params);
  if (!r) throw notFound('Review not found');
  const [products, covered, questions] = await Promise.all([
    db.query(`SELECT rp.product_code AS code, p.name, rp.holds, rp.interested FROM review_products rp
                JOIN products p ON p.code = rp.product_code WHERE rp.review_id = $1 ORDER BY p.sort`, [id]),
    db.query(`SELECT i.id, i.name FROM review_coverage rc JOIN investors i ON i.id = rc.investor_id
               WHERE rc.review_id = $1 ORDER BY i.name`, [id]),
    db.query('SELECT code, prompt, kind FROM review_questions ORDER BY sort, id'),
  ]);
  return { review: r, products: products.rows, covered: covered.rows, questions: questions.rows };
}

// Review history for the investor 360 page (handover: the next RM sees everything).
async function forInvestor(investorId) {
  const { rows: reviews } = await db.query(
    `SELECT r.id, r.quarter, r.meeting_date, r.mode, r.satisfaction, r.answers, r.verification, u.full_name AS rm_name,
            (r.investor_id <> $1) AS via_family, i.name AS primary_investor
       FROM review_coverage rc JOIN quarterly_reviews r ON r.id = rc.review_id
       JOIN users u ON u.id = r.rm_user_id JOIN investors i ON i.id = r.investor_id
      WHERE rc.investor_id = $1 ORDER BY r.meeting_date DESC`, [investorId]);
  const { rows: products } = await db.query(
    `SELECT p.code, p.name, p.category, ip.holds, ip.interested, ip.as_of FROM products p
       LEFT JOIN investor_products ip ON ip.product_code = p.code AND ip.investor_id = $1
      WHERE p.is_active ORDER BY p.sort`, [investorId]);
  return { reviews, products };
}

async function verify(user, id, { status, note }, ctx) {
  if (status === 'flagged' && !note) throw badRequest('Say why the review is flagged');
  const { rows: [r] } = await db.query(
    `UPDATE quarterly_reviews SET verification = $2, verification_note = $3, verified_by = $4, verified_at = now()
      WHERE id = $1 RETURNING id, rm_user_id, investor_id`, [id, status, note || null, user.id]);
  if (!r) throw notFound('Review not found');
  if (status === 'flagged') {
    await notify(db, { userId: r.rm_user_id, type: 'review', link: `#/reviews/${id}`,
      title: 'A quarterly review of yours was flagged', body: note });
  }
  await audit(db, { ...ctx, action: `review_${status}`, entity: 'quarterly_review', entityId: id, after: { note } });
  return r;
}

// Coverage: which clients each RM has met this quarter.
async function coverage(user, { quarter, ownerId }) {
  const q = quarterFromCode(quarter) || fyQuarter(todayIST());
  const universe = 'i.in_latest_feed AND i.total_aum > 0';
  const params = [q.code];
  const scope = scopeFilter(user, params, { ownerCol: 'i.owner_user_id', branchCol: 'i.branch_id' });
  const { rows: byRm } = await db.query(
    `SELECT u.id, u.full_name, count(i.id)::int AS clients,
            count(i.id) FILTER (WHERE EXISTS (SELECT 1 FROM review_coverage rc WHERE rc.investor_id = i.id AND rc.quarter = $1))::int AS met,
            coalesce(sum(i.total_aum),0) AS aum,
            coalesce(sum(i.total_aum) FILTER (WHERE EXISTS (SELECT 1 FROM review_coverage rc WHERE rc.investor_id = i.id AND rc.quarter = $1)),0) AS aum_met,
            (SELECT count(*) FROM quarterly_reviews r WHERE r.rm_user_id = u.id AND r.quarter = $1)::int AS meetings,
            (SELECT count(*) FROM quarterly_reviews r WHERE r.rm_user_id = u.id AND r.quarter = $1 AND r.verification = 'flagged')::int AS flagged
       FROM investors i JOIN users u ON u.id = i.owner_user_id
      WHERE ${universe} AND ${scope} GROUP BY u.id ORDER BY clients DESC`, params);

  const who = ownerId || (scopeOf(user) === 'own' ? user.id : null);
  let pending = []; let met = [];
  if (who) {
    const p2 = [q.code, who];
    const scope2 = scopeFilter(user, p2, { ownerCol: 'i.owner_user_id', branchCol: 'i.branch_id' });
    const { rows } = await db.query(
      `SELECT i.id, i.name, i.tier, i.total_aum, i.live_sip, h.name AS household, i.household_id, i.last_review_at,
              (SELECT max(rc.meeting_date) FROM review_coverage rc WHERE rc.investor_id = i.id AND rc.quarter = $1) AS met_on,
              (SELECT u2.full_name FROM review_coverage rc JOIN quarterly_reviews r ON r.id = rc.review_id JOIN users u2 ON u2.id = r.rm_user_id
                WHERE rc.investor_id = i.id ORDER BY rc.meeting_date DESC LIMIT 1) AS last_met_by
         FROM investors i LEFT JOIN households h ON h.id = i.household_id
        WHERE ${universe} AND i.owner_user_id = $2 AND ${scope2}
        ORDER BY i.total_aum DESC`, p2);
    pending = rows.filter((r) => !r.met_on);
    met = rows.filter((r) => r.met_on);
  }
  const today = todayIST();
  const daysLeft = today > q.end ? 0 : Math.max(0, Math.round((new Date(q.end) - new Date(today < q.start ? q.start : today)) / 86400000) + 1);
  return { quarter: q, daysLeft, byRm, ownerId: who, pending, met };
}

async function updateQuestion(id, d, ctx) {
  const { rows: [before] } = await db.query('SELECT * FROM review_questions WHERE id = $1', [id]);
  if (!before) throw notFound('Question not found');
  const { rows: [after] } = await db.query(
    `UPDATE review_questions SET prompt = COALESCE($2, prompt), help = COALESCE($3, help), required = COALESCE($4, required),
            is_active = COALESCE($5, is_active), sort = COALESCE($6, sort), options = COALESCE($7::jsonb, options)
      WHERE id = $1 RETURNING *`,
    [id, d.prompt, d.help, d.required, d.isActive, d.sort, d.options ? JSON.stringify(d.options) : null]);
  await audit(db, { ...ctx, action: 'update', entity: 'review_question', entityId: id, before, after });
  return after;
}

async function addQuestion(d, ctx) {
  const { rows: [q] } = await db.query(
    `INSERT INTO review_questions (code, prompt, help, kind, options, required, sort) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
    [d.code, d.prompt, d.help || null, d.kind, JSON.stringify(d.options || []), !!d.required, d.sort ?? 200]);
  await audit(db, { ...ctx, action: 'create', entity: 'review_question', entityId: q.id, after: q });
  return q;
}

async function upsertProduct(d, ctx) {
  const { rows: [p] } = await db.query(
    `INSERT INTO products (code, name, category, sort, is_active) VALUES ($1,$2,$3,$4,$5)
     ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name, category = EXCLUDED.category, sort = EXCLUDED.sort,
       is_active = EXCLUDED.is_active RETURNING *`,
    [d.code, d.name, d.category, d.sort ?? 200, d.isActive ?? true]);
  await audit(db, { ...ctx, action: 'upsert', entity: 'product', entityId: p.code, after: p });
  return p;
}

module.exports = { config, create, list, get, forInvestor, verify, coverage, updateQuestion, addQuestion, upsertProduct, cleanAnswers };
