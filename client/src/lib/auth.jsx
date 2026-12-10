// Session context: who is signed in and what they may do. Server enforces every rule; this only shapes the UI.
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, token } from './api';
import { SALES_ROLES } from './formatters';

const AuthCtx = createContext(null);

export function AuthProvider({ children }) {
  const [state, setState] = useState({ loading: true, user: null, permissions: [], directory: [], juniors: [] });

  const load = useCallback(async () => {
    if (!token.get()) { setState({ loading: false, user: null, permissions: [], directory: [], juniors: [] }); return; }
    try {
      const me = await api.get('/api/auth/me');
      const directory = me.user.mustChangePassword ? [] : await api.get('/api/org/directory');
      setState({ loading: false, user: me.user, permissions: me.permissions, directory, juniors: me.juniors || [] });
    } catch {
      token.clear();
      setState({ loading: false, user: null, permissions: [], directory: [], juniors: [] });
    }
  }, []);

  useEffect(() => {
    load();
    const onLogout = () => setState({ loading: false, user: null, permissions: [], directory: [], juniors: [] });
    window.addEventListener('sangam-logout', onLogout);
    return () => window.removeEventListener('sangam-logout', onLogout);
  }, [load]);

  const signIn = async (username, password) => {
    const r = await api.post('/api/auth/login', { username, password });
    token.set(r.token);
    await load();
    return r.user;
  };
  const changePassword = async (currentPassword, newPassword) => {
    const r = await api.post('/api/auth/change-password', { currentPassword, newPassword });
    token.set(r.token);
    await load();
  };
  const signOut = () => { token.clear(); setState({ loading: false, user: null, permissions: [], directory: [], juniors: [] }); };

  const can = (perm) => state.permissions.includes('*') || [].concat(perm).some((p) => state.permissions.includes(p));
  const isRole = (...roles) => roles.includes(state.user?.role);
  const isManager = () => isRole('admin', 'head', 'management', 'branch_manager');
  const isOps = () => isRole('ops_manager', 'ops_executive');
  const salesPeople = state.directory.filter((u) => SALES_ROLES.includes(u.role));
  // Whose book this person can switch to: leaders → every RM in scope; a senior RM → themself and their juniors.
  const myTeam = state.juniors.length ? state.directory.filter((u) => u.id === state.user?.id || state.juniors.includes(u.id)) : [];

  return (
    <AuthCtx.Provider value={{ ...state, signIn, signOut, changePassword, reload: load, can, isRole, isManager, isOps, salesPeople, myTeam }}>
      {children}
    </AuthCtx.Provider>
  );
}

export const useAuth = () => useContext(AuthCtx);
