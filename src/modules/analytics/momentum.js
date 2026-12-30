'use strict';
// Cockpit → Momentum: each RM's book report by report (AUM, live SIP, clients), so you can see who is growing and who
// is slipping, and how much of each RM's AUM change is new money rather than market movement.
const db = require('../../db/pool');
const { SALES_IN } = require('../../middleware/rbac');

const REPORTS = 12;

async function momentum() {
  const { rows: batches } = await db.query(
    `SELECT id, as_on_date FROM import_batches WHERE status = 'committed' ORDER BY as_on_date DESC, committed_at DESC LIMIT ${REPORTS}`);
  if (!batches.length) return { reports: [], rms: [] };
  batches.reverse();
  const { rows } = await db.query(
    `SELECT s.batch_id, s.owner_user_id AS id, sum(s.total_aum)::float AS aum, coalesce(sum(s.live_sip), 0)::float AS sip,
            count(*) FILTER (WHERE s.total_aum > 0)::int AS clients, count(*) FILTER (WHERE s.live_sip > 0)::int AS sip_clients,
            coalesce(sum(s.net_investment), 0)::float AS invested
       FROM investor_snapshots s WHERE s.batch_id = ANY($1) AND s.owner_user_id IS NOT NULL GROUP BY 1, 2`, [batches.map((b) => b.id)]);
  const { rows: users } = await db.query(
    `SELECT u.id, u.full_name AS name, br.name AS branch FROM users u LEFT JOIN branches br ON br.id = u.branch_id
      WHERE u.is_active AND u.role IN ${SALES_IN}`);
  const idx = Object.fromEntries(batches.map((b, i) => [b.id, i]));
  const blank = () => batches.map(() => null);
  const by = {};
  for (const r of rows) {
    const k = by[r.id] || (by[r.id] = { aum: blank(), sip: blank(), clients: blank(), sip_clients: blank(), invested: blank() });
    for (const f of ['aum', 'sip', 'clients', 'sip_clients', 'invested']) k[f][idx[r.batch_id]] = r[f];
  }
  const ch = (a) => { const v = a.filter((x) => x !== null); return v.length > 1 ? { from: v[0], to: v.at(-1), diff: v.at(-1) - v[0], pct: v[0] ? (100 * (v.at(-1) - v[0])) / v[0] : null } : null; };
  const rms = users.filter((u) => by[u.id]).map((u) => {
    const s = by[u.id]; const aum = ch(s.aum); const inv = ch(s.invested);
    // AUM change = money put in (net investment change) + the rest, which is market movement.
    const flows = inv ? inv.diff : null;
    return { ...u, series: s, aum, sip: ch(s.sip), clients: ch(s.clients), sipClients: ch(s.sip_clients),
      flows, market: aum && flows !== null ? aum.diff - flows : null };
  }).sort((a, b) => (b.aum?.pct ?? -1e9) - (a.aum?.pct ?? -1e9));
  return { reports: batches.map((b) => b.as_on_date), rms };
}

module.exports = { momentum };
