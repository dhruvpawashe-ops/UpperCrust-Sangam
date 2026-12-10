'use strict';
const { forbidden } = require('../lib/errors');

const ROLES = ['admin', 'head', 'management', 'branch_manager', 'senior_rm', 'rm', 'ops_manager', 'ops_executive'];
// People who hold a client book: they appear on leaderboards, targets, SIP and growth views.
const SALES_ROLES = ['rm', 'senior_rm', 'branch_manager'];
const SALES_IN = `(${SALES_ROLES.map((r) => `'${r}'`).join(',')})`; // for SQL: role IN ${SALES_IN}

const PERMISSIONS = {
  admin:          ['*'],
  head:           ['investors.read', 'investors.edit', 'analytics.team', 'analytics.ops', 'targets.manage', 'audit.read',
                   'reviews.verify', 'sales.work', 'tickets.raise', 'tickets.view_all', 'imports.view',
                   'contests.manage', 'head.view', 'clients.reassign', 'meetings.manage'],
  management:     ['investors.read', 'investors.edit', 'analytics.team', 'targets.manage', 'audit.read', 'reviews.verify',
                   'sales.work', 'tickets.raise', 'tickets.view_all', 'imports.view', 'head.view', 'clients.reassign', 'meetings.manage'],
  branch_manager: ['investors.read', 'investors.edit', 'analytics.team', 'targets.manage',
                   'sales.work', 'tickets.raise', 'meetings.manage'],
  senior_rm:      ['investors.read', 'investors.edit', 'sales.work', 'tickets.raise', 'team.juniors'],
  rm:             ['investors.read', 'investors.edit', 'sales.work', 'tickets.raise'],
  ops_manager:    ['investors.read', 'tickets.raise', 'tickets.work', 'tickets.assign', 'tickets.view_all',
                   'tickets.config', 'imports.manage', 'imports.view', 'analytics.ops'],
  ops_executive:  ['investors.read', 'tickets.raise', 'tickets.work'],
};

const can = (user, perm) => {
  const p = PERMISSIONS[user.role] || [];
  return p.includes('*') || p.includes(perm);
};

const requirePerm = (...perms) => (req, res, next) =>
  perms.some((p) => can(req.user, p)) ? next() : next(forbidden());

// Data scope for anything owned by an RM (investors, opportunities, leads, activities).
// Returns 'all' | 'branch' | 'own'.
function scopeOf(user) {
  if (['admin', 'head', 'management', 'ops_manager', 'ops_executive'].includes(user.role)) return 'all';
  if (user.role === 'branch_manager') return 'branch';
  return 'own';
}

// Appends a WHERE fragment restricting rows to the user's scope.
// ownerCol: column holding the owning user id; branchCol: column holding the branch id.
function scopeFilter(user, params, { ownerCol, branchCol }) {
  const scope = scopeOf(user);
  if (scope === 'all') return 'TRUE';
  if (scope === 'branch') {
    if (!user.branch_id) return 'FALSE';
    params.push(user.branch_id);
    return `${branchCol} = $${params.length}`;
  }
  params.push(user.id);
  return `${ownerCol} = $${params.length}`;
}

// Whose book the caller may open one RM at a time: their own, and for a senior RM the RMs who report to them.
const canViewRm = (user, rmId) => rmId === user.id || (user.juniors || []).includes(rmId);

module.exports = { ROLES, SALES_ROLES, SALES_IN, PERMISSIONS, can, requirePerm, scopeOf, scopeFilter, canViewRm };
