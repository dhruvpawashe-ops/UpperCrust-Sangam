'use strict';
const router = require('express').Router();
const svc = require('./service');
const { requirePerm } = require('../../middleware/rbac');
const { parse, z, uuid } = require('../../lib/validate');
const { ah } = require('../../lib/http');

router.get('/feed', requirePerm('head.view'), ah(async (req, res) => {
  const q = parse(z.object({ days: z.coerce.number().int().min(1).max(90).default(7), kind: z.enum(svc.KINDS).optional(),
    userId: uuid.optional(), limit: z.coerce.number().int().min(1).max(500).default(200) }), req.query);
  res.json(await svc.feed(q));
}));

module.exports = router;
