'use strict';
// The rules in force: built-in defaults (config/milestones) with any admin changes on top.
const db = require('../../db/pool');
const { RULES, BY_CODE } = require('../../config/milestones');
const { audit } = require('../../lib/audit');
const { badRequest } = require('../../lib/errors');

async function effective(c = db) {
  const { rows } = await c.query('SELECT rule, enabled, steps FROM milestone_settings');
  const saved = new Map(rows.map((r) => [r.rule, r]));
  return Object.fromEntries(RULES.map((r) => {
    const s = saved.get(r.code);
    return [r.code, { enabled: s ? s.enabled : true, steps: (s?.steps?.length ? s.steps.map(Number) : r.steps) || null }];
  }));
}

async function list() {
  const eff = await effective();
  return RULES.map((r) => ({ ...r, defaults: r.steps, ...eff[r.code] }));
}

async function update(code, { enabled, steps }, ctx) {
  const rule = BY_CODE[code];
  if (!rule) throw badRequest('Unknown milestone');
  if (steps && !rule.steps) throw badRequest('This milestone has no amounts to set');
  const clean = steps ? [...new Set(steps.map(Number))].filter((n) => n > 0).sort((a, b) => a - b) : null;
  if (steps && !clean.length) throw badRequest('Give at least one amount above zero');
  const cur = (await effective())[code];
  await db.query(
    `INSERT INTO milestone_settings (rule, enabled, steps, updated_by) VALUES ($1,$2,$3,$4)
     ON CONFLICT (rule) DO UPDATE SET enabled = EXCLUDED.enabled, steps = EXCLUDED.steps, updated_by = EXCLUDED.updated_by, updated_at = now()`,
    [code, enabled ?? cur.enabled, clean || (rule.steps ? cur.steps : null), ctx.actorId]);
  await audit(db, { ...ctx, action: 'update', entity: 'milestone_rule', entityId: null, after: { code, enabled, steps: clean } });
  return (await list()).find((r) => r.code === code);
}

module.exports = { effective, list, update };
