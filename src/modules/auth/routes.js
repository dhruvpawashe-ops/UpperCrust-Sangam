'use strict';
const router = require('express').Router();
const rateLimit = require('express-rate-limit');
const svc = require('./service');
const { authenticate } = require('../../middleware/auth');
const { PERMISSIONS } = require('../../middleware/rbac');
const { ah } = require('../../lib/http');

const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false,
  message: { error: 'Too many login attempts. Wait 15 minutes.' } });

router.post('/login', loginLimiter, ah(async (req, res) => {
  res.json(await svc.login(req.body?.username, req.body?.password, req.ip));
}));

router.get('/me', authenticate, (req, res) => {
  res.json({ user: svc.publicUser(req.user), permissions: PERMISSIONS[req.user.role], juniors: req.user.juniors || [] });
});

router.post('/change-password', authenticate, ah(async (req, res) => {
  res.json(await svc.changePassword(req.user.id, req.body?.currentPassword, req.body?.newPassword, req.ip));
}));

router.post('/logout-all', authenticate, ah(async (req, res) => {
  await svc.logoutAll(req.user.id);
  res.json({ ok: true });
}));

module.exports = router;
