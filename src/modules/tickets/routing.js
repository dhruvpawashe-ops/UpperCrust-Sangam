'use strict';
// Who a new operations ticket goes to. Each request type can name its handlers (Settings → Request types);
// the least busy of them gets it. A type with no handlers, or none active, goes to the least busy of the whole team.
const db = require('../../db/pool');
const { audit } = require('../../lib/audit');
const { badRequest, notFound } = require('../../lib/errors');
const { ACTIVE } = require('./statuses');

const OPS = ['ops_manager', 'ops_executive'];

async function pickAssignee(c, categoryId) {
  const { rows } = await c.query(
    `WITH named AS (
       SELECT h.user_id FROM ticket_category_handlers h JOIN users u ON u.id = h.user_id
        WHERE h.category_id = $3 AND u.is_active AND u.role = ANY($2))
     SELECT u.id FROM users u LEFT JOIN tickets t ON t.assigned_to = u.id AND t.status = ANY($1)
      WHERE u.is_active AND u.role = ANY($2)
        AND (NOT EXISTS (SELECT 1 FROM named) OR u.id IN (SELECT user_id FROM named))
      GROUP BY u.id, u.role ORDER BY (u.role = 'ops_executive') DESC, count(t.id), random() LIMIT 1`,
    [ACTIVE, OPS, categoryId || null]);
  return rows[0]?.id || null;
}

// Handlers of every type, for Settings and for the "who will get this" hint when raising a ticket.
async function handlers() {
  const { rows } = await db.query(
    `SELECT h.category_id, u.id, u.full_name FROM ticket_category_handlers h JOIN users u ON u.id = h.user_id
      WHERE u.is_active ORDER BY u.full_name`);
  const out = {};
  for (const r of rows) (out[r.category_id] ||= []).push({ id: r.id, full_name: r.full_name });
  return out;
}

async function setHandlers(categoryId, userIds, ctx) {
  return db.tx(async (c) => {
    const { rows: [cat] } = await c.query('SELECT id, audience FROM ticket_categories WHERE id = $1', [categoryId]);
    if (!cat) throw notFound('Request type not found');
    if (cat.audience === 'anyone') throw badRequest('This type goes to a chosen colleague, not to operations');
    const ids = [...new Set(userIds)];
    if (ids.length) {
      const { rows } = await c.query('SELECT id FROM users WHERE id = ANY($1) AND is_active AND role = ANY($2)', [ids, OPS]);
      if (rows.length !== ids.length) throw badRequest('Only active people in operations can handle a request type');
    }
    const { rows: before } = await c.query('SELECT user_id FROM ticket_category_handlers WHERE category_id = $1', [categoryId]);
    await c.query('DELETE FROM ticket_category_handlers WHERE category_id = $1', [categoryId]);
    if (ids.length) {
      await c.query('INSERT INTO ticket_category_handlers (category_id, user_id) SELECT $1, unnest($2::uuid[])', [categoryId, ids]);
    }
    await audit(c, { ...ctx, action: 'update', entity: 'ticket_category_handlers', entityId: String(categoryId),
      before: { users: before.map((r) => r.user_id) }, after: { users: ids } });
    return ids;
  });
}

module.exports = { pickAssignee, handlers, setHandlers };
