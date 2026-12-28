'use strict';
const router = require('express').Router();
const multer = require('multer');
const svc = require('./service');
const { badRequest } = require('../../lib/errors');
const { requirePerm } = require('../../middleware/rbac');
const { parse, z, uuid, optUuid, text, money } = require('../../lib/validate');
const { ah } = require('../../lib/http');
const { ctx } = require('../../lib/audit');

const PRI = z.enum(['low', 'medium', 'high', 'critical']);

router.get('/categories', ah(async (req, res) => res.json(await svc.categories(req.query.all === '1'))));

router.patch('/categories/:id', requirePerm('tickets.config'), ah(async (req, res) => {
  const d = parse(z.object({ name: text(100).min(2), slaHours: z.number().int().min(1).max(2000),
    defaultPriority: PRI, checklist: text(500), isActive: z.boolean() }).partial(), req.body);
  res.json(await svc.updateCategory(parse(z.coerce.number().int(), req.params.id), d, ctx(req)));
}));

// Who handles each operations request type (Settings → Request types).
router.get('/handlers', ah(async (req, res) => res.json(await svc.handlers())));
router.put('/categories/:id/handlers', requirePerm('tickets.config'), ah(async (req, res) => {
  const { userIds } = parse(z.object({ userIds: z.array(uuid).max(20) }), req.body);
  res.json({ userIds: await svc.setHandlers(parse(z.coerce.number().int(), req.params.id), userIds, ctx(req)) });
}));

router.get('/', ah(async (req, res) => {
  res.json(await svc.list(req.user, parse(z.object({
    view: z.enum(['active', 'closed', 'all']).default('active'),
    mine: z.coerce.boolean().optional(), raisedByMe: z.coerce.boolean().optional(),
    assigneeId: uuid.optional(), categoryId: z.coerce.number().int().optional(),
    status: z.string().max(20).optional(), breached: z.coerce.boolean().optional(), q: z.string().max(80).optional(),
    waitingOnMe: z.coerce.boolean().optional(),
  }), req.query)));
}));

router.post('/', requirePerm('tickets.raise'), ah(async (req, res) => {
  const d = parse(z.object({
    categoryId: z.number().int(), subject: text(200).min(3), description: text(5000).optional(), priority: PRI.optional(),
    investorId: optUuid, amount: money.optional(), amc: text(100).optional(), folio: text(40).optional(),
    scheme: text(200).optional(), assigneeId: optUuid, watcherIds: z.array(uuid).max(20).optional(),
  }), req.body);
  res.status(201).json(await svc.create(req.user, d, ctx(req)));
}));

router.get('/summary', ah(async (req, res) => res.json(await svc.summary(req.user))));

router.get('/:id', ah(async (req, res) => res.json(await svc.detail(req.user, parse(uuid, req.params.id)))));

router.post('/:id/transition', ah(async (req, res) => {
  const d = parse(z.object({
    status: z.enum(['in_progress', 'pending_client', 'pending_rm', 'pending_amc', 'resolved', 'closed', 'cancelled']),
    note: text(3000).optional(), rating: z.number().int().min(1).max(5).optional(),
  }), req.body);
  res.json(await svc.transition(req.user, parse(uuid, req.params.id), d, ctx(req)));
}));

router.post('/:id/assign', ah(async (req, res) => {
  const { assigneeId } = parse(z.object({ assigneeId: uuid }), req.body);
  await svc.assign(req.user, parse(uuid, req.params.id), assigneeId, ctx(req));
  res.json({ ok: true });
}));

// Attachments: photos, PDFs and office files up to 5 MB, kept with the ticket.
const OK_TYPES = /^(image\/(png|jpe?g|webp|heic|heif)|application\/pdf|text\/csv|application\/(msword|vnd\.openxmlformats-officedocument\..+|vnd\.ms-excel))$/;
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 1 } });
const fileOf = (req) => {
  if (!req.file) return undefined;
  if (!OK_TYPES.test(req.file.mimetype)) throw badRequest('Only photos, PDFs, Word, Excel or CSV files can be attached');
  return { name: req.file.originalname, mime: req.file.mimetype, size: req.file.size, data: req.file.buffer };
};

const jsonList = (v) => { try { return v ? JSON.parse(v) : undefined; } catch { throw badRequest('Tagged people could not be read'); } };

// Chat message: JSON, or a form with a file (fields arrive as text).
router.post('/:id/comments', upload.single('file'), ah(async (req, res) => {
  const raw = req.is('multipart/form-data') ? { body: req.body.body || '', isInternal: req.body.isInternal === 'true',
    mentionIds: jsonList(req.body.mentionIds) } : req.body;
  const d = parse(z.object({ body: text(5000).default(''), isInternal: z.boolean().optional(), mentionIds: z.array(uuid).max(20).optional() }), raw);
  res.status(201).json(await svc.comment(req.user, parse(uuid, req.params.id), { ...d, file: fileOf(req) }, ctx(req)));
}));

// Edit an active ticket.
router.patch('/:id', ah(async (req, res) => {
  const d = parse(z.object({
    subject: text(200).min(3), description: text(5000).nullable(), priority: PRI, categoryId: z.number().int(),
    investorId: uuid.nullable(), amount: money.nullable(), amc: text(100).nullable(), folio: text(40).nullable(),
    scheme: text(200).nullable(), dueAt: z.string().datetime({ offset: true }),
  }).partial(), req.body);
  res.json(await svc.update(req.user, parse(uuid, req.params.id), d, ctx(req)));
}));

router.post('/:id/watchers', ah(async (req, res) => {
  const { userIds } = parse(z.object({ userIds: z.array(uuid).min(1).max(20) }), req.body);
  await svc.watch(req.user, parse(uuid, req.params.id), userIds, ctx(req));
  res.json({ ok: true });
}));
router.delete('/:id/watchers/:userId', ah(async (req, res) => {
  await svc.unwatch(req.user, parse(uuid, req.params.id), parse(uuid, req.params.userId), ctx(req));
  res.json({ ok: true });
}));

// quiet=1: files added while raising the ticket, which already told everyone it exists.
router.post('/:id/files', upload.single('file'), ah(async (req, res) => {
  if (!req.file) throw badRequest('Attach a file (up to 5 MB)');
  res.status(201).json(await svc.attach(req.user, parse(uuid, req.params.id), fileOf(req), ctx(req), { quiet: req.query.quiet === '1' }));
}));
router.get('/:id/files/:fileId', ah(async (req, res) => {
  const f = await svc.download(req.user, parse(uuid, req.params.id), parse(uuid, req.params.fileId));
  res.setHeader('Content-Type', f.mime);
  res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(f.file_name)}`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.send(f.data);
}));
router.delete('/:id/files/:fileId', ah(async (req, res) => {
  await svc.removeFile(req.user, parse(uuid, req.params.id), parse(uuid, req.params.fileId), ctx(req));
  res.json({ ok: true });
}));

module.exports = router;
