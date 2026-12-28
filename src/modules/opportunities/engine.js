'use strict';
// Syncs engine-generated opportunities with the current state of the book.
// Runs inside the caller's transaction (import commit) or on its own (daily job).
const { CONDITION_RULES, EVENT_RULES, DUE_DAYS } = require('./rules');
const { addDays, todayIST } = require('../../lib/dates');

const RULE_BY_TYPE = new Map(CONDITION_RULES.map((r) => [r.type, r]));

async function loadInvestors(c) {
  const { rows } = await c.query(
    `SELECT id, owner_user_id, tier, nj_age_years, net_sales_fy, tax_sales_fy, active_ewa, live_sip, topup_sip,
            latest_sip_date, elss_sip, mf_aum, xirr, needs_with_gap, sip_gap, lumpsum_gap,
            to_char(last_review_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') AS last_review_ymd
       FROM investors WHERE in_latest_feed`);
  return rows;
}

/**
 * @param c        pg client (in a transaction)
 * @param asOn     business date the rules evaluate against (YYYY-MM-DD)
 * @param batchId  latest committed import batch
 * @param events   investor_events rows created by this batch (optional)
 */
async function sync(c, { asOn, batchId, events = [] }) {
  const investors = await loadInvestors(c);
  const desired = new Map(); // `${investorId}|${type}` → opp
  const owner = new Map(investors.map((i) => [i.id, i.owner_user_id]));

  for (const inv of investors) {
    for (const rule of CONDITION_RULES) {
      if (rule.test(inv, { asOn })) {
        desired.set(`${inv.id}|${rule.type}`, { investorId: inv.id, type: rule.type, kind: rule.kind,
          persistent: false, ...rule.build(inv, { asOn }) });
      }
    }
  }
  for (const e of events) {
    const mk = EVENT_RULES[e.event_type];
    if (!mk || !owner.has(e.investor_id)) continue;
    const o = mk(e);
    desired.set(`${e.investor_id}|${o.type}`, { investorId: e.investor_id, persistent: true, ...o });
  }

  const { rows: open } = await c.query(
    `SELECT id, investor_id, type, persistent FROM opportunities
      WHERE source = 'engine' AND status IN ('open','in_progress')`);
  const openKey = new Map(open.map((o) => [`${o.investor_id}|${o.type}`, o]));

  // Deadlines run from today (when the RM sees it), not from the report date.
  const today = todayIST();
  const toInsert = [];
  const toUpdate = [];
  for (const [k, d] of desired) {
    const row = {
      investor_id: d.investorId, type: d.type, kind: d.kind, title: d.title, detail: d.detail,
      potential_value: d.value === null || d.value === undefined ? null : Math.round(d.value),
      priority: d.priority, owner_user_id: owner.get(d.investorId) || null, persistent: d.persistent,
      due_date: addDays(today, DUE_DAYS[d.priority]),
    };
    if (openKey.has(k)) toUpdate.push({ id: openKey.get(k).id, ...row });
    else toInsert.push(row);
  }
  // Condition no longer true → close automatically. Persistent alerts are left for the RM.
  // Outcome: rule decides converted vs expired from the data; investors gone from the feed expire.
  const invById = new Map(investors.map((i) => [i.id, i]));
  const toClose = open.filter((o) => !o.persistent && RULE_BY_TYPE.has(o.type)
    && !desired.has(`${o.investor_id}|${o.type}`))
    .map((o) => {
      const inv = invById.get(o.investor_id);
      const rule = RULE_BY_TYPE.get(o.type);
      const status = !inv ? 'expired' : rule.outcome ? rule.outcome(inv) : 'converted';
      return { id: o.id, status };
    });

  // Alerts the data has since answered: a stopped SIP that is running again needs no "save the SIP" call.
  const settled = open.filter((o) => o.persistent && o.type === 'SIP_STOPPED' && !desired.has(`${o.investor_id}|${o.type}`)
    && Number(invById.get(o.investor_id)?.live_sip) > 0).map((o) => o.id);
  if (settled.length) {
    await c.query(
      `UPDATE opportunities SET status = 'converted', closed_at = now(), system_closed = true, closed_batch = $2,
              closed_reason = 'The SIP is running again per the latest NJ data', updated_at = now()
        WHERE id = ANY($1)`, [settled, batchId]);
  }

  if (toInsert.length) {
    await c.query(
      `INSERT INTO opportunities (investor_id, type, kind, title, detail, potential_value, priority,
                                  owner_user_id, persistent, due_date, generated_batch, source)
       SELECT x.investor_id, x.type, x.kind, x.title, x.detail, x.potential_value, x.priority,
              x.owner_user_id, x.persistent, x.due_date, $2, 'engine'
         FROM jsonb_to_recordset($1::jsonb) AS x(investor_id uuid, type text, kind text, title text, detail text,
              potential_value numeric, priority smallint, owner_user_id uuid, persistent boolean, due_date date)`,
      [JSON.stringify(toInsert), batchId]);
  }
  if (toUpdate.length) {
    await c.query(
      `UPDATE opportunities o SET title = x.title, detail = x.detail, potential_value = x.potential_value,
              priority = LEAST(o.priority, x.priority), owner_user_id = x.owner_user_id, updated_at = now()
         FROM jsonb_to_recordset($1::jsonb) AS x(id uuid, title text, detail text, potential_value numeric,
              priority smallint, owner_user_id uuid)
        WHERE o.id = x.id`, [JSON.stringify(toUpdate)]);
  }
  if (toClose.length) {
    await c.query(
      `UPDATE opportunities o SET status = x.status, closed_at = now(), system_closed = true, closed_batch = $2,
              closed_reason = CASE WHEN x.status = 'converted' THEN 'Verified by latest NJ data'
                                   ELSE 'No longer applicable per latest NJ data' END,
              updated_at = now()
         FROM jsonb_to_recordset($1::jsonb) AS x(id uuid, status text) WHERE o.id = x.id`,
      [JSON.stringify(toClose), batchId]);
  }
  return { created: toInsert.length, refreshed: toUpdate.length,
    converted: toClose.filter((x) => x.status === 'converted').length,
    expired: toClose.filter((x) => x.status === 'expired').length, settled: settled.length };
}

module.exports = { sync };
