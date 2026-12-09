'use strict';
// POST /api/exports — turn a table the user is looking at into an Excel file, and record who exported what.
const router = require('express').Router();
const express = require('express');
const svc = require('./service');
const { parse, z, text } = require('../../lib/validate');
const { ah } = require('../../lib/http');
const { ctx } = require('../../lib/audit');

const value = z.union([z.string().max(2000), z.number(), z.boolean(), z.null()]);

router.post('/', express.json({ limit: '15mb' }), ah(async (req, res) => {
  const d = parse(z.object({
    name: text(80).min(1),
    columns: z.array(text(80)).min(1).max(60),
    rows: z.array(z.array(value).max(60)).max(svc.MAX_ROWS),
  }), req.body);
  const { file, buffer } = await svc.build(d, ctx(req));
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(file)}`);
  res.send(buffer);
}));

module.exports = router;
