// Session context: who is signed in and what they may do. Server enforces every rule; this only shapes the UI.
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, token } from './api';

const AuthCtx = createContext(null);

export function AuthProvider({ children }) {
  const [state, setState] = useState({ loading: true, user: null, permissions: [], directory: [] });

  const load = useCallback(async () => {
    if (!token.get()) { setState({ loading: false, user: null, permissions: [], directory: [] }); return; }
    try {
      const me = await api.get('/api/auth/me');
      const directory = me.user.mustChangePassword ? [] : await api.get('/api/org/directory');
      setState({ loading: false, user: me.user, permissions: me.permissions, directory });
    } catch {
      token.clear();
      setState({ loading: false, user: null, permissions: [], directory: [] });
    }
  }, []);

  useEffect(() => {
    load();
    const onLogout = () => setState({ loading: false, user: null, permissions: [], directory: [] });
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
  const signOut = () => { token.clear(); setState({ loading: false, user: null, permissions: [], directory: [] }); };

  const can = (perm) => state.permissions.includes('*') || [].concat(perm).some((p) => state.permissions.includes(p));
  const isRole = (...roles) => roles.includes(state.user?.role);
  const isManager = () => isRole('admin', 'head', 'management', 'branch_manager');
  const isOps = () => isRole('ops_manager', 'ops_executive');
  const salesPeople = state.directory.filter((u) => ['rm', 'branch_manager'].includes(u.role));

  return (
    <AuthCtx.Provider value={{ ...state, signIn, signOut, changePassword, reload: load, can, isRole, isManager, isOps, salesPeople }}>
      {children}
    </AuthCtx.Provider>
  );
}

export const useAuth = () => useContext(AuthCtx);
