'use strict';
// SIPs → Analysis: what the bounce data says across every loaded SIP report, not just the latest month. How the
// bounce rate moves and why, how many bounces get paid later and how fast (by RM), clients who keep bouncing, and
// which ticket sizes, payment modes and fund houses bounce most.
const db = require('../../db/pool');
const { ownerScope } = require('../insights/scope');
const { AMC_SQL } = require('../txns/schemes');

const BOUNCED = `t.status IN ('cancelled','recovered')`;
const REPEAT_DAYS = 180;
const SIZE = `CASE WHEN t.amount < 1000 THEN 'Under ₹1k' WHEN t.amount < 2500 THEN '₹1k–2.5k' WHEN t.amount < 5000 THEN '₹2.5k–5k'
  WHEN t.amount < 10000 THEN '₹5k–10k' WHEN t.amount < 25000 THEN '₹10k–25k' ELSE '₹25k and above' END`;
const SIZES = ['Under ₹1k', '₹1k–2.5k', '₹2.5k–5k', '₹5k–10k', '₹10k–25k', '₹25k and above'];
const MODE = `CASE WHEN t.payment_mode ILIKE '%upi%' THEN 'UPI mandate' WHEN t.payment_mode ILIKE '%ach%' OR t.payment_mode ILIKE '%ecs%' THEN 'NACH / ECS mandate'
  WHEN t.payment_mode IS NULL OR t.payment_mode IN ('NA','') THEN 'Not given' ELSE 'Other (net banking, NEFT)' END`;
const rate = (b, n) => (n ? (100 * b) / n : null);

async function analysis(user, { userId }) {
  const params = [];
  const scope = ownerScope(user, userId || null, params);
  const FROM = `FROM sip_txns t JOIN investors i ON i.id = t.investor_id WHERE t.is_sip AND ${scope}`;
  const group = (expr, extra = '') => db.query(
    `SELECT ${expr} AS name, count(*)::int AS total, count(*) FILTER (WHERE ${BOUNCED})::int AS bounced,
            coalesce(sum(t.amount) FILTER (WHERE ${BOUNCED}), 0)::float AS bounced_amt ${FROM} GROUP BY 1 ${extra}`, params);
  const [span, months, reasons, rms, repeat, sizes, modes, amcs] = await Promise.all([
    db.query(`SELECT min(t.txn_date) AS f, max(t.txn_date) AS t, count(*)::int AS n ${FROM}`, params),
    group(`to_char(date_trunc('month', t.txn_date), 'YYYY-MM')`, 'ORDER BY 1'),
    db.query(`SELECT to_char(date_trunc('month', t.txn_date), 'YYYY-MM') AS m, coalesce(t.reason_group, 'Other') AS reason, count(*)::int AS n
                ${FROM} AND ${BOUNCED} GROUP BY 1, 2`, params),
    db.query(`SELECT u.id, coalesce(u.full_name, 'Not mapped to an RM') AS rm, count(*)::int AS total,
                     count(*) FILTER (WHERE ${BOUNCED})::int AS bounced, count(*) FILTER (WHERE t.status = 'recovered')::int AS recovered,
                     coalesce(sum(t.amount) FILTER (WHERE t.status = 'cancelled'), 0)::float AS lost_amt,
                     avg(t.recovered_at::date - t.txn_date) FILTER (WHERE t.status = 'recovered')::float AS days
                ${FROM.replace('WHERE', 'LEFT JOIN users u ON u.id = i.owner_user_id WHERE')} GROUP BY u.id, u.full_name`, params),
    db.query(`WITH lim AS (SELECT max(t.txn_date) AS t ${FROM})
              SELECT i.id, i.name, u.full_name AS rm, i.live_sip::float AS live_sip, count(*)::int AS bounces,
                     count(DISTINCT date_trunc('month', t.txn_date))::int AS months, sum(t.amount)::float AS amount,
                     max(t.txn_date) AS last_date, string_agg(DISTINCT coalesce(t.reason_group, 'Other'), ', ') AS reasons,
                     count(*) FILTER (WHERE t.status = 'recovered')::int AS recovered
                FROM sip_txns t JOIN investors i ON i.id = t.investor_id LEFT JOIN users u ON u.id = i.owner_user_id
               WHERE t.is_sip AND ${scope} AND ${BOUNCED} AND t.txn_date > (SELECT t FROM lim) - ${REPEAT_DAYS}
               GROUP BY i.id, u.full_name HAVING count(DISTINCT t.txn_date) >= 2
               ORDER BY count(*) DESC, sum(t.amount) DESC LIMIT 100`, params),
    group(SIZE), group(MODE, 'ORDER BY 2 DESC'),
    group(AMC_SQL('t.scheme'), 'HAVING count(*) >= 20 ORDER BY 2 DESC LIMIT 15'),
  ]);
  const s = span.rows[0];
  const all = months.rows.reduce((a, m) => ({ total: a.total + m.total, bounced: a.bounced + m.bounced }), { total: 0, bounced: 0 });
  const rec = rms.rows.reduce((a, r) => ({ b: a.b + r.bounced, r: a.r + r.recovered, d: a.d + (r.days || 0) * r.recovered }), { b: 0, r: 0, d: 0 });
  const top = Object.entries(reasons.rows.reduce((a, r) => ({ ...a, [r.reason]: (a[r.reason] || 0) + r.n }), {}))
    .sort((a, b) => b[1] - a[1]).map(([k]) => k);
  const shown = top.slice(0, 5);
  const shape = (r) => ({ ...r, rate: rate(r.bounced, r.total) });
  return {
    span: s.n ? { from: s.f, to: s.t } : null,
    totals: { ...all, rate: rate(all.bounced, all.total), recovered: rec.r, recoveryRate: rate(rec.r, rec.b), days: rec.r ? rec.d / rec.r : null },
    months: months.rows.map(shape),
    reasons: { names: [...shown, ...(top.length > 5 ? ['Other reasons'] : [])],
      months: months.rows.map((m) => {
        const row = { m: m.name };
        for (const r of reasons.rows.filter((x) => x.m === m.name)) {
          const k = shown.includes(r.reason) ? r.reason : 'Other reasons';
          row[k] = (row[k] || 0) + r.n;
        }
        return row;
      }) },
    rms: rms.rows.map((r) => ({ ...shape(r), recoveryRate: rate(r.recovered, r.bounced) })).filter((r) => r.total).sort((a, b) => b.bounced - a.bounced),
    repeat: repeat.rows, repeatDays: REPEAT_DAYS,
    sizes: SIZES.map((k) => shape(sizes.rows.find((r) => r.name === k) || { name: k, total: 0, bounced: 0, bounced_amt: 0 })),
    modes: modes.rows.map(shape), amcs: amcs.rows.map(shape).sort((a, b) => b.rate - a.rate),
  };
}

module.exports = { analysis };
