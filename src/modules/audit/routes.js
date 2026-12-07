'use strict';
const router = require('express').Router();
const db = require('../../db/pool');
const { requirePerm } = require('../../middleware/rbac');
const { parse, z, uuid } = require('../../lib/validate');
const { ah } = require('../../lib/http');

router.get('/', requirePerm('audit.read'), ah(async (req, res) => {
  const f = parse(z.object({ entity: z.string().max(40).optional(), entityId: z.string().max(80).optional(),
    actorId: uuid.optional(), limit: z.coerce.number().int().min(1).max(500).default(200) }), req.query);
  const params = []; const w = ['TRUE'];
  if (f.entity) { params.push(f.entity); w.push(`a.entity = $${params.length}`); }
  if (f.entityId) { params.push(f.entityId); w.push(`a.entity_id = $${params.length}`); }
  if (f.actorId) { params.push(f.actorId); w.push(`a.actor_id = $${params.length}`); }
  params.push(f.limit);
  const { rows } = await db.query(
    `SELECT a.id, a.action, a.entity, a.entity_id, a.before, a.after, a.ip, a.at, u.full_name AS actor
       FROM audit_log a LEFT JOIN users u ON u.id = a.actor_id WHERE ${w.join(' AND ')}
      ORDER BY a.id DESC LIMIT $${params.length}`, params);
  res.json(rows);
}));

module.exports = router;
