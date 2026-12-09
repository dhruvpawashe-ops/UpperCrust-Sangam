'use strict';
const { forbidden } = require('../lib/errors');

const ROLES = ['admin', 'head', 'management', 'branch_manager', 'rm', 'ops_manager', 'ops_executive'];

const PERMISSIONS = {
  admin:          ['*'],
  head:           ['investors.read', 'investors.edit', 'analytics.team', 'analytics.ops', 'targets.manage', 'audit.read',
                   'reviews.verify', 'sales.work', 'tickets.raise', 'tickets.view_all', 'imports.view',
                   'contests.manage', 'head.view', 'clients.reassign', 'meetings.manage'],
  management:     ['investors.read', 'investors.edit', 'analytics.team', 'targets.manage', 'audit.read', 'reviews.verify',
                   'sales.work', 'tickets.raise', 'tickets.view_all', 'imports.view', 'head.view', 'clients.reassign', 'meetings.manage'],
  branch_manager: ['investors.read', 'investors.edit', 'analytics.team', 'targets.manage',
                   'sales.work', 'tickets.raise', 'meetings.manage'],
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

module.exports = { ROLES, PERMISSIONS, can, requirePerm, scopeOf, scopeFilter };
