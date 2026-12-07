// Session state shared by pages.
export const session = { user: null, permissions: [], directory: [] };

export const can = (perm) => session.permissions.includes('*') || session.permissions.includes(perm);
export const isRole = (...roles) => roles.includes(session.user?.role);
export const isManager = () => isRole('admin', 'head', 'management', 'branch_manager');
export const isOps = () => isRole('ops_manager', 'ops_executive');
