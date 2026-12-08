import { useState } from 'react';
import toast from 'react-hot-toast';
import AppShell from '../components/layout/AppShell';
import { Field } from '../components/ui/bits';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { roleName } from '../lib/formatters';

export default function Account() {
  const { user, changePassword, signOut } = useAuth();
  const [f, setF] = useState({ current: '', next: '', again: '' });
  const save = async () => {
    if (f.next !== f.again) return toast.error('New passwords do not match');
    try { await changePassword(f.current, f.next); setF({ current: '', next: '', again: '' }); toast.success('Password changed'); } catch (e) { toast.error(e.message); }
  };
  const everywhere = async () => { try { await api.post('/api/auth/logout-all'); signOut(); } catch (e) { toast.error(e.message); } };
  return (
    <AppShell title="My account" subtitle={`${user.fullName} · ${roleName(user.role)} · @${user.username}`}>
      <div className="g2">
        <div className="panel">
          <div className="panel-t">Change password</div>
          <div className="panel-sub">At least 10 characters with letters and numbers.</div>
          <Field label="Current password"><input type="password" autoComplete="current-password" value={f.current} onChange={(e) => setF({ ...f, current: e.target.value })} /></Field>
          <Field label="New password"><input type="password" autoComplete="new-password" value={f.next} onChange={(e) => setF({ ...f, next: e.target.value })} /></Field>
          <Field label="New password again"><input type="password" autoComplete="new-password" value={f.again} onChange={(e) => setF({ ...f, again: e.target.value })} /></Field>
          <button className="btn btn-gold" onClick={save}>Change password</button>
        </div>
        <div className="panel">
          <div className="panel-t">Sessions</div>
          <div className="panel-sub">Lost a phone or used a shared computer? Sign out of Sangam on every device.</div>
          <button className="btn btn-red" onClick={everywhere}>Sign out everywhere</button>
        </div>
      </div>
    </AppShell>
  );
}
