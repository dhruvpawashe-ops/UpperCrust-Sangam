'use strict';
const { z } = require('zod');
const { badRequest } = require('./errors');

// Parses with a zod schema; strips unknown keys so clients can never write fields we didn't whitelist.
function parse(schema, data) {
  const r = schema.safeParse(data);
  if (!r.success) {
    const details = r.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message }));
    throw badRequest(`Invalid input: ${details.map((d) => `${d.field || 'body'} ${d.message}`).join('; ')}`, details);
  }
  return r.data;
}

const uuid = z.string().uuid();
const optUuid = uuid.nullable().optional();
const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'must be YYYY-MM-DD');
const isoDateTime = z.string().datetime({ offset: true }).or(dateStr);
const money = z.coerce.number().finite().min(0).max(1e13);
const text = (max = 500) => z.string().trim().max(max);

const page = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(500).default(50),
});

module.exports = { z, parse, uuid, optUuid, dateStr, isoDateTime, money, text, page };
