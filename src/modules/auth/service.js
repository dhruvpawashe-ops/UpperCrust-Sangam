'use strict';
const jwt = require('jsonwebtoken');
const db = require('../../db/pool');
const pw = require('./password');
const { audit } = require('../../lib/audit');
const { unauthorized, badRequest } = require('../../lib/errors');

const MAX_FAILS = 5;
const LOCK_MINUTES = 15;
let cfg;
let DUMMY; // real hash so unknown usernames take as long as wrong passwords
const init = (c) => { cfg = c; DUMMY = require('bcryptjs').hashSync('not-a-real-password-1', 12); };

const sign = (u) => jwt.sign({ sub: u.id, tv: u.token_version }, cfg.jwtSecret, { expiresIn: cfg.jwtTtl, algorithm: 'HS256' });

const publicUser = (u) => ({
  id: u.id, username: u.username, fullName: u.full_name, role: u.role,
  branchId: u.branch_id, mustChangePassword: u.must_change_password,
});

async function login(username, password, ip) {
  if (!username || !password) throw badRequest('Username and password are required');
  const { rows } = await db.query('SELECT * FROM users WHERE lower(username) = lower($1)', [username.trim()]);
  const u = rows[0];
  if (!u) { await pw.verify(password, DUMMY); throw unauthorized('Invalid username or password'); }
  if (!u.is_active) throw unauthorized('Account is deactivated');
  if (u.locked_until && new Date(u.locked_until) > new Date()) {
    throw unauthorized('Account locked after repeated failed attempts. Try again in 15 minutes or ask admin.');
  }
  const ok = await pw.verify(password, u.password_hash);
  if (!ok) {
    const fails = u.failed_logins + 1;
    await db.query(
      `UPDATE users SET failed_logins = $2::int,
              locked_until = CASE WHEN $2::int >= $3::int THEN now() + make_interval(mins => $4::int) ELSE locked_until END
        WHERE id = $1`, [u.id, fails, MAX_FAILS, LOCK_MINUTES]);
    await audit(db, { actorId: u.id, action: 'login_failed', entity: 'user', entityId: u.id, ip });
    throw unauthorized('Invalid username or password');
  }
  await db.query('UPDATE users SET failed_logins = 0, locked_until = NULL, last_login_at = now() WHERE id = $1', [u.id]);
  await audit(db, { actorId: u.id, action: 'login', entity: 'user', entityId: u.id, ip });
  return { token: sign(u), user: publicUser(u) };
}

async function changePassword(userId, current, next, ip) {
  const { rows } = await db.query('SELECT * FROM users WHERE id = $1', [userId]);
  const u = rows[0];
  if (!(await pw.verify(current || '', u.password_hash))) throw badRequest('Current password is incorrect');
  pw.assertStrong(next);
  if (current === next) throw badRequest('New password must differ from the current one');
  const { rows: upd } = await db.query(
    `UPDATE users SET password_hash = $2, must_change_password = false, token_version = token_version + 1,
            updated_at = now() WHERE id = $1 RETURNING *`, [userId, await pw.hash(next)]);
  await audit(db, { actorId: userId, action: 'password_changed', entity: 'user', entityId: userId, ip });
  return { token: sign(upd[0]), user: publicUser(upd[0]) };
}

async function logoutAll(userId) {
  await db.query('UPDATE users SET token_version = token_version + 1 WHERE id = $1', [userId]);
}

module.exports = { init, login, changePassword, logoutAll, publicUser };
