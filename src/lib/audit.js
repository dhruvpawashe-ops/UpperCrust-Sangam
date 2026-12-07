'use strict';
// Writes an immutable audit row. Pass a tx client when inside a transaction.
async function audit(db, { actorId, action, entity, entityId, before, after, ip }) {
  await db.query(
    `INSERT INTO audit_log (actor_id, action, entity, entity_id, before, after, ip)
     VALUES ($1,$2,$3,$4,$5,$6,$7)`,
    [actorId || null, action, entity, entityId ? String(entityId) : null,
     before ? JSON.stringify(redact(before)) : null, after ? JSON.stringify(redact(after)) : null, ip || null],
  );
}
const SECRET = /(password|_enc$|token)/i;
function redact(obj) {
  if (!obj || typeof obj !== 'object') return obj;
  const out = {};
  for (const [k, v] of Object.entries(obj)) out[k] = SECRET.test(k) ? '[redacted]' : v;
  return out;
}
const ctx = (req) => ({ actorId: req.user?.id, ip: req.ip });
module.exports = { audit, ctx };
