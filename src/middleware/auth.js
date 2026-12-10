'use strict';
const jwt = require('jsonwebtoken');
const db = require('../db/pool');
const { unauthorized, forbidden } = require('../lib/errors');

let SECRET;
const init = (cfg) => { SECRET = cfg.jwtSecret; };

// Verifies the JWT AND re-reads the user, so deactivation / password change
// (token_version bump) takes effect immediately.
async function authenticate(req, res, next) {
  try {
    const h = req.headers.authorization || '';
    if (!h.startsWith('Bearer ')) throw unauthorized();
    let payload;
    try { payload = jwt.verify(h.slice(7), SECRET, { algorithms: ['HS256'] }); }
    catch { throw unauthorized('Session expired, please sign in again'); }
    const { rows } = await db.query(
      `SELECT id, username, full_name, role, branch_id, manager_id, is_active, token_version, must_change_password
         FROM users WHERE id = $1`, [payload.sub]);
    const u = rows[0];
    if (!u || !u.is_active || u.token_version !== payload.tv) throw unauthorized('Session expired, please sign in again');
    // A senior RM can also open the books of the RMs who report to them.
    if (u.role === 'senior_rm') {
      u.juniors = (await db.query('SELECT id FROM users WHERE manager_id = $1 AND is_active', [u.id])).rows.map((r) => r.id);
    }
    req.user = u;
    next();
  } catch (e) { next(e); }
}

// Blocks everything except password change until a temporary password is replaced.
function requirePasswordFresh(req, res, next) {
  if (req.user.must_change_password) return next(forbidden('Please change your temporary password first'));
  next();
}

module.exports = { init, authenticate, requirePasswordFresh };
