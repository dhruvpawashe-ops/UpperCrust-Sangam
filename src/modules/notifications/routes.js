'use strict';
const router = require('express').Router();
const svc = require('./service');
const { parse, z, uuid } = require('../../lib/validate');
const { ah } = require('../../lib/http');

router.get('/', ah(async (req, res) => res.json(await svc.list(req.user.id, { unreadOnly: req.query.unread === '1' }))));
router.post('/read', ah(async (req, res) => {
  const { ids } = parse(z.object({ ids: z.union([z.literal('all'), z.array(uuid).max(200)]) }), req.body);
  await svc.markRead(req.user.id, ids);
  res.json({ ok: true });
}));
module.exports = router;
