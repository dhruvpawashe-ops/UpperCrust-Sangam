'use strict';
// Book health score, 0–100, per RM: equal parts worth 20 points each, built from the NJ reports and Sangam's own records.
// SIP discipline counts once a SIP transaction report is loaded; the score is scaled to 100 either way.
const db = require('../../db/pool');
const { hasPms } = require('./scope');

// [key, label, what it measures, value → points]
const lin = (v, zero, full) => Math.round(20 * Math.max(0, Math.min(1, (v - zero) / (full - zero))));
const PARTS = [
  ['sip', 'SIP reach', 'clients with a live SIP', (v) => lin(v, 0, 60), 'Full marks at 60% of clients'],
  ['contact', 'Contact reach', 'clients spoken to in the last 90 days', (v) => lin(v, 0, 80), 'Full marks at 80% of clients'],
  ['spread', 'Spread', 'book outside the top 10 clients', (v) => lin(v, 10, 70), 'Full marks when the top 10 hold 30% or less'],
  ['returns', 'Clients in profit', 'AUM above what clients invested', (v) => lin(v, 80, 100), 'Full marks when no client is below cost'],
  ['products', 'Product reach', 'clients holding something beyond mutual funds', (v) => lin(v, 0, 25), 'Full marks at 25% of clients'],
  ['sipcare', 'SIP discipline', 'SIP debits that went through last month', (v) => lin(v, 90, 99), 'Full marks when 99% of SIP debits go through'],
];

async function scores(userIds) {
  if (!userIds.length) return {};
  const { rows } = await db.query(
    `WITH b AS (
       SELECT i.owner_user_id AS uid, i.total_aum, i.mf_aum, i.total_investment, i.live_sip, i.last_contacted_at,
              (${hasPms('i')} OR EXISTS (SELECT 1 FROM holdings x WHERE x.investor_id = i.id AND x.status = 'active' AND x.deleted_at IS NULL)) AS beyond_mf,
              row_number() OVER (PARTITION BY i.owner_user_id ORDER BY i.total_aum DESC) AS rk
         FROM investors i WHERE i.in_latest_feed AND i.total_aum > 0 AND i.owner_user_id = ANY($1))
     SELECT uid, count(*)::int AS clients,
            100.0 * count(*) FILTER (WHERE live_sip > 0) / count(*) AS sip,
            100.0 * count(*) FILTER (WHERE last_contacted_at >= now() - interval '90 days') / count(*) AS contact,
            100 - 100.0 * sum(total_aum) FILTER (WHERE rk <= 10) / nullif(sum(total_aum), 0) AS spread,
            100 - 100.0 * coalesce(sum(mf_aum) FILTER (WHERE mf_aum < total_investment), 0) / nullif(sum(mf_aum), 0) AS returns,
            100.0 * count(*) FILTER (WHERE beyond_mf) / count(*) AS products,
            (SELECT 100 - 100.0 * count(*) FILTER (WHERE t.status = 'cancelled') / NULLIF(count(*), 0)
               FROM sip_txns t JOIN investors x ON x.id = t.investor_id
              WHERE x.owner_user_id = b.uid AND t.is_sip
                AND t.batch_id = (SELECT id FROM sip_batches WHERE status = 'committed' ORDER BY committed_at DESC LIMIT 1)) AS sipcare
       FROM b GROUP BY uid`, [userIds]);
  const out = {};
  for (const r of rows) {
    const parts = PARTS.filter(([key]) => key !== 'sipcare' || r.sipcare !== null).map(([key, label, about, fn, rule]) => {
      const value = r[key] === null ? 0 : Number(r[key]);
      return { key, label, about, rule, value, points: fn(value) };
    });
    const raw = parts.reduce((a, p) => a + p.points, 0);
    out[r.uid] = { score: Math.round((100 * raw) / (20 * parts.length)), clients: r.clients, small: r.clients < 20, parts };
  }
  return out;
}

module.exports = { scores };
