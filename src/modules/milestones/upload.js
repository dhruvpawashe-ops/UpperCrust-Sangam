'use strict';
// Milestones found right after a client report (NJ Investor List / Business Insight) is loaded.
// The report is compared with the one before it, so the very first report never posts anything.
const db = require('../../db/pool');
const { effective } = require('./settings');
const { checkPeople, checkFirm } = require('./marks');
const targets = require('./targets');
const { record } = require('./post');
const { inrRound } = require('../../lib/money');

// Each RM's book now, and the same clients in the report before. Comparing like for like means clients moved to
// an RM (NJ name mapping, Cockpit) never look like growth they earned; only real growth crosses a mark.
const bookSql = `SELECT n.owner_user_id AS id,
       sum(n.total_aum)::float AS aum, sum(n.live_sip)::float AS sip,
       count(*) FILTER (WHERE n.total_aum > 0 OR n.live_sip > 0)::int AS clients,
       coalesce(sum(p.total_aum), 0)::float AS p_aum, coalesce(sum(p.live_sip), 0)::float AS p_sip,
       count(p.investor_id) FILTER (WHERE p.total_aum > 0 OR p.live_sip > 0)::int AS p_clients
  FROM investor_snapshots n LEFT JOIN investor_snapshots p ON p.batch_id = $2 AND p.investor_id = n.investor_id
 WHERE n.batch_id = $1 AND n.owner_user_id IS NOT NULL GROUP BY n.owner_user_id`;
const firmSql = 'SELECT coalesce(sum(total_aum), 0)::float AS aum, coalesce(sum(live_sip), 0)::float AS sip FROM investor_snapshots WHERE batch_id = $1';

// One post per RM for each kind of big business in this upload.
const BIG = {
  big_sip: {
    events: ['sip_started', 'sip_increased'],
    text: (name, xs) => ({ title: xs.length === 1 ? `${name} brought in a ${inrRound(xs[0])} monthly SIP`
      : `${name} brought in ${xs.length} big SIPs worth ${inrRound(xs.reduce((a, b) => a + b, 0))} a month` }),
  },
  big_investment: {
    events: ['fresh_investment'],
    text: (name, xs) => ({ title: xs.length === 1 ? `${name} brought in ${inrRound(xs[0])} of fresh investment`
      : `${name} brought in ${inrRound(xs.reduce((a, b) => a + b, 0))} of fresh investment from ${xs.length} clients` }),
  },
  big_client: {
    events: ['new_investor'],
    text: (name, xs) => ({ title: xs.length === 1 ? `${name} welcomed a new ${inrRound(xs[0])} client`
      : `${name} welcomed ${xs.length} new clients with ${inrRound(xs.reduce((a, b) => a + b, 0))} between them` }),
  },
};

async function bigBusiness(c, S, batchId, people, sourceRef) {
  const { rows } = await c.query(
    `SELECT e.event_type, coalesce(e.amount, i.total_aum)::float AS amount, i.owner_user_id AS uid
       FROM investor_events e JOIN investors i ON i.id = e.investor_id
      WHERE e.batch_id = $1 AND e.event_type IN ('sip_started','sip_increased','fresh_investment','new_investor')
        AND i.owner_user_id IS NOT NULL`, [batchId]);
  let n = 0;
  for (const [rule, def] of Object.entries(BIG)) {
    const cfg = S[rule];
    if (!cfg.enabled) continue;
    const min = cfg.steps[0];
    const byRm = new Map();
    for (const r of rows) {
      if (!def.events.includes(r.event_type) || r.amount < min || !people.has(r.uid)) continue;
      byRm.set(r.uid, [...(byRm.get(r.uid) || []), r.amount]);
    }
    for (const [uid, xs] of byRm) {
      xs.sort((a, b) => b - a);
      const body = rule === 'big_client' ? 'Welcome to the UpperCrust family.' : null;
      if (await record(c, { key: `${rule}:${uid}:${batchId}`, rule, userId: uid, sourceRef, body, ...def.text(people.get(uid), xs) })) n += 1;
    }
  }
  return n;
}

async function afterNjCommit(batchId) {
  return db.tx(async (c) => {
    const S = await effective(c);
    const { rows: [b] } = await c.query(`SELECT id, as_on_date, committed_at, source FROM import_batches WHERE id = $1 AND status = 'committed'`, [batchId]);
    if (!b) return { skipped: 'not committed' };
    const { rows: [prev] } = await c.query(
      `SELECT id, source FROM import_batches WHERE status IN ('committed','superseded') AND id <> $1
          AND (as_on_date < $2 OR (as_on_date = $2 AND committed_at < $3))
        ORDER BY as_on_date DESC, committed_at DESC LIMIT 1`, [batchId, b.as_on_date, b.committed_at]);
    if (!prev) return { skipped: 'first report' };
    // A different kind of NJ report counts clients and AUM differently: it is a new baseline, not growth.
    if (prev.source !== b.source) return { skipped: 'new kind of report' };
    const sourceRef = `nj:${batchId}`;

    const [{ rows: books }, { rows: [now] }, { rows: [was] }, { rows: users }] = await Promise.all([
      c.query(bookSql, [batchId, prev.id]), c.query(firmSql, [batchId]), c.query(firmSql, [prev.id]),
      c.query('SELECT id, full_name FROM users WHERE is_active'),
    ]);
    const people = new Map(users.map((u) => [u.id, u.full_name]));
    const rmRows = books.filter((r) => people.has(r.id));
    const diff = (k) => rmRows.map((r) => ({ id: r.id, name: people.get(r.id), before: r[`p_${k}`], after: r[k] }));

    let posts = 0;
    posts += await checkPeople(c, { rule: 'rm_aum', cfg: S.rm_aum, people: diff('aum'), sourceRef,
      text: (n, m) => ({ title: `${n} crossed ${inrRound(m)} AUM`, body: 'A big milestone for their book. Congratulations! 🎉' }) });
    posts += await checkPeople(c, { rule: 'rm_sip_book', cfg: S.rm_sip_book, people: diff('sip'), sourceRef,
      text: (n, m) => ({ title: `${n}’s live SIP book crossed ${inrRound(m)} a month`, body: 'Steady money, every month. Well done!' }) });
    posts += await checkPeople(c, { rule: 'rm_clients', cfg: S.rm_clients, people: diff('clients'), sourceRef,
      text: (n, m) => ({ title: `${n} now looks after ${m.toLocaleString('en-IN')} clients`, body: 'That’s a lot of families trusting the team.' }) });
    posts += await checkFirm(c, { rule: 'firm_aum', cfg: S.firm_aum, before: was.aum, after: now.aum, sourceRef,
      text: (m) => ({ title: `UpperCrust Wealth crossed ${inrRound(m)} AUM`, body: 'A milestone for the whole team. Thank you, everyone! 🎉' }) });
    posts += await checkFirm(c, { rule: 'firm_sip', cfg: S.firm_sip, before: was.sip, after: now.sip, sourceRef,
      text: (m) => ({ title: `Our live SIP book crossed ${inrRound(m)} a month`, body: 'Every rupee of it set up by this team. 🎉' }) });
    posts += await bigBusiness(c, S, batchId, people, sourceRef);
    posts += await targets.check(c, { cfg: S.target_hit, asOn: b.as_on_date, sourceRef });
    return { posts };
  });
}

module.exports = { afterNjCommit };
