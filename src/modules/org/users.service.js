'use strict';
const db = require('../../db/pool');
const pw = require('../auth/password');
const { audit } = require('../../lib/audit');
const { notFound, badRequest } = require('../../lib/errors');

const COLS = `u.id, u.username, u.full_name, u.email, u.phone, u.role, u.branch_id, b.name AS branch_name,
  u.manager_id, m.full_name AS manager_name, u.arn, u.euin, u.is_active, u.must_change_password, u.auto_created,
  u.last_login_at, u.created_at, to_char(u.birth_date, 'YYYY-MM-DD') AS birth_date, to_char(u.joined_on, 'YYYY-MM-DD') AS joined_on`;

async function list({ includeInactive = false } = {}) {
  const { rows } = await db.query(
    `SELECT ${COLS} FROM users u LEFT JOIN branches b ON b.id = u.branch_id
       LEFT JOIN users m ON m.id = u.manager_id
      WHERE $1 OR u.is_active ORDER BY u.role, u.full_name`, [includeInactive]);
  return rows;
}

async function get(id) {
  const { rows } = await db.query(
    `SELECT ${COLS} FROM users u LEFT JOIN branches b ON b.id = u.branch_id
       LEFT JOIN users m ON m.id = u.manager_id WHERE u.id = $1`, [id]);
  if (!rows[0]) throw notFound('User not found');
  return rows[0];
}

async function create(data, ctx) {
  pw.assertStrong(data.tempPassword);
  if (data.role === 'branch_manager' && !data.branchId) throw badRequest('Branch managers need a branch');
  const hash = await pw.hash(data.tempPassword);
  const { rows } = await db.query(
    `INSERT INTO users (username, full_name, email, phone, role, branch_id, manager_id, arn, euin, password_hash, birth_date, joined_on)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id`,
    [data.username.toLowerCase(), data.fullName, data.email || null, data.phone || null, data.role,
     data.branchId || null, data.managerId || null, data.arn || null, data.euin || null, hash, data.birthDate || null, data.joinedOn || null]);
  const user = await get(rows[0].id);
  await audit(db, { ...ctx, action: 'create', entity: 'user', entityId: user.id, after: user });
  return user;
}

const FIELD_MAP = { fullName: 'full_name', email: 'email', phone: 'phone', role: 'role', branchId: 'branch_id',
  managerId: 'manager_id', arn: 'arn', euin: 'euin', isActive: 'is_active', birthDate: 'birth_date', joinedOn: 'joined_on' };

async function update(id, data, ctx) {
  const before = await get(id);
  if (id === ctx.actorId && (data.isActive === false || (data.role && data.role !== 'admin'))) {
    throw badRequest('You cannot deactivate or demote yourself');
  }
  const sets = []; const params = [id];
  for (const [k, col] of Object.entries(FIELD_MAP)) {
    if (data[k] !== undefined) { params.push(data[k]); sets.push(`${col} = $${params.length}`); }
  }
  if (!sets.length) return before;
  // Role/branch/activation changes must invalidate live sessions.
  if (data.role !== undefined || data.isActive !== undefined || data.branchId !== undefined) {
    sets.push('token_version = token_version + 1');
  }
  await db.tx(async (c) => {
    await c.query(`UPDATE users SET ${sets.join(', ')}, updated_at = now() WHERE id = $1`, params);
    if (data.branchId !== undefined) {
      // keep denormalised branch on owned records in step
      await c.query('UPDATE investors SET branch_id = $2 WHERE owner_user_id = $1', [id, data.branchId]);
      await c.query('UPDATE leads SET branch_id = $2 WHERE owner_user_id = $1', [id, data.branchId]);
    }
  });
  const after = await get(id);
  await audit(db, { ...ctx, action: 'update', entity: 'user', entityId: id, before, after });
  return after;
}

async function resetPassword(id, tempPassword, ctx) {
  pw.assertStrong(tempPassword);
  await get(id);
  await db.query(
    `UPDATE users SET password_hash = $2, must_change_password = true, token_version = token_version + 1,
            failed_logins = 0, locked_until = NULL, auto_created = false, updated_at = now() WHERE id = $1`, [id, await pw.hash(tempPassword)]);
  await audit(db, { ...ctx, action: 'reset_password', entity: 'user', entityId: id });
}

module.exports = { list, get, create, update, resetPassword };
