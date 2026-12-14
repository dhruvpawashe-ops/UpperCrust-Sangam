'use strict';
const router = require('express').Router();
const users = require('./users.service');
const rmcodes = require('./rmcodes.service');
const db = require('../../db/pool');
const { requirePerm, ROLES } = require('../../middleware/rbac');
const { parse, z, uuid, text } = require('../../lib/validate');
const { ah } = require('../../lib/http');
const { ctx, audit } = require('../../lib/audit');

const adminOnly = requirePerm('users.manage');

// Lightweight directory every signed-in user may read (for assignee pickers).
router.get('/directory', ah(async (req, res) => {
  const { rows } = await db.query(
    `SELECT id, full_name, role, branch_id FROM users WHERE is_active ORDER BY full_name`);
  res.json(rows);
}));

router.get('/branches', ah(async (req, res) => {
  res.json((await db.query('SELECT * FROM branches ORDER BY name')).rows);
}));

router.post('/branches', adminOnly, ah(async (req, res) => {
  const b = parse(z.object({ name: text(100).min(2), city: text(100).optional() }), req.body);
  const { rows } = await db.query('INSERT INTO branches (name, city) VALUES ($1,$2) RETURNING *', [b.name, b.city || null]);
  await audit(db, { ...ctx(req), action: 'create', entity: 'branch', entityId: rows[0].id, after: rows[0] });
  res.status(201).json(rows[0]);
}));

const userBase = {
  fullName: text(120).min(2),
  email: z.string().email().max(200).nullable().optional(),
  phone: text(20).nullable().optional(),
  role: z.enum(ROLES),
  branchId: z.number().int().positive().nullable().optional(),
  managerId: uuid.nullable().optional(),
  arn: text(30).nullable().optional(),
  euin: text(30).nullable().optional(),
  birthDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  joinedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
};

router.get('/users', adminOnly, ah(async (req, res) => {
  res.json(await users.list({ includeInactive: req.query.all === '1' }));
}));

router.post('/users', adminOnly, ah(async (req, res) => {
  const data = parse(z.object({
    ...userBase,
    username: z.string().trim().regex(/^[a-z0-9._@-]{3,80}$/i, '3-80 letters, digits, . _ - @ (e.g. manoj@uppercrustwealth.com)'),
    tempPassword: z.string().min(10).max(100),
  }), req.body);
  res.status(201).json(await users.create(data, ctx(req)));
}));

router.patch('/users/:id', adminOnly, ah(async (req, res) => {
  const id = parse(uuid, req.params.id);
  const data = parse(z.object({ ...userBase, isActive: z.boolean() }).partial(), req.body);
  res.json(await users.update(id, data, ctx(req)));
}));

router.post('/users/:id/reset-password', adminOnly, ah(async (req, res) => {
  const id = parse(uuid, req.params.id);
  const { tempPassword } = parse(z.object({ tempPassword: z.string().min(10).max(100) }), req.body);
  await users.resetPassword(id, tempPassword, ctx(req));
  res.json({ ok: true });
}));

router.get('/rm-codes', adminOnly, ah(async (req, res) => res.json(await rmcodes.list())));

router.post('/rm-codes/auto-link', adminOnly, ah(async (req, res) => res.json(await rmcodes.autoLinkAll(ctx(req)))));

router.put('/rm-codes/:code', adminOnly, ah(async (req, res) => {
  const { userId } = parse(z.object({ userId: uuid.nullable() }), req.body);
  res.json(await rmcodes.assign(req.params.code, userId, ctx(req)));
}));

module.exports = router;
