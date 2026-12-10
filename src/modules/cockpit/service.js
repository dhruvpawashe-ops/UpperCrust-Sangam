'use strict';
const { SALES_IN } = require('../../middleware/rbac');
// Admin cockpit: the whole team at a glance, how the book moved report by report, moving clients between RMs,
// and setting one target for many RMs at once.
const db = require('../../db/pool');
const insights = require('../insights/service');
const { scores } = require('../insights/score');
const targets = require('../targets/service');
const notify = require('../notifications/service');
const { audit } = require('../../lib/audit');
const { badRequest, forbidden } = require('../../lib/errors');
const { targetMetrics } = require('../../config/business');

// Every RM on every measure, plus their book health score.
async function grid(user) {
  const team = new Set(await targets.teamUserIds(user));
  const lb = await insights.leaderboard();
  const rows = lb.rows.filter((r) => team.has(r.id));
  const sc = await scores(rows.map((r) => r.id));
  return { ...lb, rows: rows.map((r) => ({ ...r, health_score: sc[r.id]?.score ?? null })) };
}

// Book across every client-report upload, firm-wide (or one RM), using the owner as of each report.
async function trends(user, userId) {
  const team = await targets.teamUserIds(user);
  if (userId && !team.includes(userId)) throw forbidden();
  const ids = userId ? [userId] : team;
  const { rows } = await db.query(
    `SELECT b.id, b.as_on_date, b.source,
            count(*) FILTER (WHERE s.total_aum > 0 OR s.live_sip > 0)::int AS clients,
            coalesce(sum(s.total_aum), 0) AS aum, coalesce(sum(s.live_sip), 0) AS live_sip,
            count(*) FILTER (WHERE s.live_sip > 0)::int AS sip_clients,
            coalesce(sum(s.mf_aum), 0) - coalesce(sum(s.total_investment), 0) AS gain
       FROM import_batches b JOIN investor_snapshots s ON s.batch_id = b.id
      WHERE b.status = 'committed' AND s.owner_user_id = ANY($1)
      GROUP BY b.id ORDER BY b.as_on_date`, [ids]);
  return { userId: userId || null, points: rows };
}

// Move clients to another RM. The move sticks across NJ uploads until an admin hands the client back to the NJ mapping
// (toUserId = null). Open actions and open tasks on those clients move with them; both RMs are told.
// "Every client matching" (instead of a picked list): all current clients of one RM, or unassigned, optionally one tier.
async function idsMatching({ ownerId, unassigned, tier }) {
  const params = []; const w = ['in_latest_feed'];
  if (unassigned) w.push('owner_user_id IS NULL');
  else if (ownerId) { params.push(ownerId); w.push(`owner_user_id = $${params.length}`); }
  else throw badRequest('Choose whose clients to move');
  if (tier) { params.push(tier); w.push(`tier = $${params.length}`); }
  const { rows } = await db.query(`SELECT id FROM investors WHERE ${w.join(' AND ')}`, params);
  return rows.map((r) => r.id);
}

async function reassign(user, { investorIds: picked, matching, toUserId, reason }, ctx) {
  const investorIds = picked?.length ? picked : matching ? await idsMatching(matching) : [];
  if (!investorIds.length) throw badRequest('Pick at least one client');
  return db.tx(async (c) => {
    let to = null;
    if (toUserId) {
      const { rows: [u] } = await c.query(`SELECT id, full_name, branch_id FROM users WHERE id = $1 AND is_active AND role IN ${SALES_IN}`, [toUserId]);
      if (!u) throw badRequest('Pick an active RM');
      to = u;
    }
    const { rows: before } = await c.query(
      `SELECT i.id, i.name, i.owner_user_id, i.rm_code, r.user_id AS nj_owner, nu.branch_id AS nj_branch
         FROM investors i LEFT JOIN rm_codes r ON r.code = i.rm_code LEFT JOIN users nu ON nu.id = r.user_id
        WHERE i.id = ANY($1)`, [investorIds]);
    if (before.length !== investorIds.length) throw badRequest('Some clients were not found');
    for (const b of before) {
      const owner = to ? to.id : b.nj_owner;
      const branch = to ? to.branch_id : b.nj_branch;
      await c.query(
        `UPDATE investors SET owner_user_id = $2, branch_id = $3, owner_override = $4,
                owner_override_by = $5, owner_override_at = CASE WHEN $4::uuid IS NULL THEN NULL ELSE now() END, updated_at = now()
          WHERE id = $1`, [b.id, owner, branch, to ? to.id : null, to ? user.id : null]);
      await c.query(`UPDATE opportunities SET owner_user_id = $2, updated_at = now() WHERE investor_id = $1 AND status IN ('open','in_progress')`, [b.id, owner]);
      if (owner) await c.query(`UPDATE tasks SET assigned_to = $2, updated_at = now() WHERE investor_id = $1 AND status IN ('open','in_progress') AND assigned_to = $3`, [b.id, owner, b.owner_user_id]);
    }
    const moved = before.filter((b) => (to ? to.id : b.nj_owner) !== b.owner_user_id);
    const fromIds = [...new Set(moved.map((b) => b.owner_user_id).filter(Boolean))];
    if (to && moved.length) {
      await notify.notify(c, { userId: to.id, type: 'clients_moved', title: `${moved.length} client${moved.length > 1 ? 's' : ''} moved to you`,
        body: reason || moved.slice(0, 3).map((b) => b.name).join(', '), link: '/clients' });
    }
    for (const f of fromIds) {
      if (to && f === to.id) continue;
      const n = moved.filter((b) => b.owner_user_id === f).length;
      await notify.notify(c, { userId: f, type: 'clients_moved', title: `${n} client${n > 1 ? 's' : ''} moved ${to ? `to ${to.full_name}` : 'back to the NJ mapping'}`, body: reason || null, link: '/clients' });
    }
    await audit(c, { ...ctx, action: to ? 'reassign' : 'reassign_reset', entity: 'investor', entityId: null,
      after: { to: to?.id || 'nj_mapping', count: before.length, moved: moved.length, reason: reason || null, investorIds } });
    return { requested: before.length, moved: moved.length };
  });
}

// One target for many RMs at once.
async function bulkTargets(user, { userIds, periodStart, metric, targetValue }, ctx) {
  if (!targetMetrics.includes(metric)) throw badRequest('Unknown target measure');
  for (const id of userIds) await targets.upsert(user, { userId: id, periodStart, metric, targetValue }, ctx);
  return { set: userIds.length };
}

// Every Excel download in the last 90 days: who, what, how many rows, and whether it had mobile/PAN/email.
async function exportsLog() {
  const { rows } = await db.query(
    `SELECT a.id, a.at, u.full_name AS actor, u.role, a.after->>'name' AS name, (a.after->>'rows')::int AS rows,
            coalesce(a.after->'sensitive', '[]'::jsonb) AS sensitive, a.ip
       FROM audit_log a LEFT JOIN users u ON u.id = a.actor_id
      WHERE a.action = 'export' AND a.at > now() - interval '90 days' ORDER BY a.id DESC LIMIT 1000`);
  return rows;
}

module.exports = { exportsLog, grid, trends, reassign, bulkTargets };
