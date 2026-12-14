// Users: create, change role/branch/manager, deactivate, reset password. Auto-created RM logins are flagged until a password is issued.
import { useState } from 'react';
import { FileDown, KeyRound } from 'lucide-react';
import toast from 'react-hot-toast';
import { api } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { ago, roleName, ROLES } from '../../lib/formatters';
import DataTable from '../ui/DataTable';
import { Modal } from '../ui/Overlay';
import { Field, Select, Status } from '../ui/bits';
import Spinner from '../ui/Spinner';
import LoginSheet from './LoginSheet';

const temp = () => `Sangam${Math.random().toString(36).slice(2, 6)}${Math.floor(1000 + Math.random() * 9000)}`;

function UserModal({ user, branches, managers, onClose, onSaved }) {
  const [f, setF] = useState({ username: '', fullName: user?.full_name || '', role: user?.role || 'rm', branchId: user?.branch_id ? String(user.branch_id) : '',
    managerId: user?.manager_id || '', email: user?.email || '', phone: user?.phone || '', arn: user?.arn || '', euin: user?.euin || '', birthDate: user?.birth_date || '', joinedOn: user?.joined_on || '', tempPassword: temp() });
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e?.target ? e.target.value : e }));
  const save = async () => {
    const body = { fullName: f.fullName.trim(), role: f.role, branchId: f.branchId ? Number(f.branchId) : null, managerId: f.managerId || null,
      email: f.email || null, phone: f.phone || null, arn: f.arn || null, euin: f.euin || null,
      birthDate: f.birthDate || null, joinedOn: f.joinedOn || null };
    try {
      if (user) await api.patch(`/api/org/users/${user.id}`, body);
      else await api.post('/api/org/users', { ...body, username: f.username.trim(), tempPassword: f.tempPassword });
      toast.success(user ? 'Saved' : `Created — temporary password ${f.tempPassword}`, { duration: 10000 }); onSaved(); onClose();
    } catch (e) { toast.error(e.message); }
  };
  return (
    <Modal title={user ? `Edit · ${user.full_name}` : 'Add a person'} onClose={onClose} wide
      footer={<><button className="btn btn-ghost" onClick={onClose}>Cancel</button><button className="btn btn-gold" onClick={save}>Save</button></>}>
      <div className="g3">
        {!user && <Field label="Username"><input type="text" value={f.username} onChange={set('username')} placeholder="name@uppercrustwealth.com" /></Field>}
        <Field label="Full name"><input type="text" value={f.fullName} onChange={set('fullName')} /></Field>
        <Field label="Role"><Select value={f.role} onChange={set('role')} options={ROLES.map((r) => [r, roleName(r)])} /></Field>
        <Field label="Branch"><Select value={f.branchId} onChange={set('branchId')} blank="—" options={branches.map((b) => [String(b.id), b.name])} /></Field>
        <Field label="Reports to"><Select value={f.managerId} onChange={set('managerId')} blank="—" options={managers.map((m) => [m.id, m.full_name])} /></Field>
        <Field label="Email"><input type="email" value={f.email} onChange={set('email')} /></Field>
        <Field label="Phone"><input type="text" value={f.phone} onChange={set('phone')} /></Field>
        <Field label="ARN"><input type="text" value={f.arn} onChange={set('arn')} /></Field>
        <Field label="EUIN"><input type="text" value={f.euin} onChange={set('euin')} /></Field>
        <Field label="Birthday" hint="For the birthday post on the team feed. The year is never shown."><input type="date" value={f.birthDate} onChange={set('birthDate')} /></Field>
        <Field label="Joined UpperCrust on" hint="For work anniversary posts."><input type="date" value={f.joinedOn} onChange={set('joinedOn')} /></Field>
        {!user && <Field label="Temporary password" hint="Share it privately; they must change it at first sign-in."><input type="text" value={f.tempPassword} onChange={set('tempPassword')} /></Field>}
      </div>
    </Modal>
  );
}

function ResetModal({ user, onClose, onSaved }) {
  const [pw, setPw] = useState(temp());
  const save = async () => {
    try { await api.post(`/api/org/users/${user.id}/reset-password`, { tempPassword: pw }); toast.success(`Password for ${user.username}: ${pw}`, { duration: 15000 }); onSaved(); onClose(); } catch (e) { toast.error(e.message); }
  };
  return (
    <Modal title={`Issue password · ${user.full_name}`} onClose={onClose} footer={<button className="btn btn-gold" onClick={save}>Set temporary password</button>}>
      <p className="small">Username <b>{user.username}</b>. They will be asked to choose their own password at first sign-in, and are signed out everywhere else.</p>
      <Field label="Temporary password"><input type="text" value={pw} onChange={(e) => setPw(e.target.value)} /></Field>
    </Modal>
  );
}

export default function People({ branches }) {
  const [all, setAll] = useState(false);
  const [modal, setModal] = useState(null);
  const { data, reload } = useApi(() => api.get('/api/org/users', { all: all ? '1' : undefined }), [all]);
  if (!data) return <Spinner />;
  const managers = data.filter((u) => ['admin', 'head', 'management', 'branch_manager', 'senior_rm', 'ops_manager'].includes(u.role));
  const pending = data.filter((u) => u.auto_created && u.is_active);
  const toggle = async (u) => { try { await api.patch(`/api/org/users/${u.id}`, { isActive: !u.is_active }); toast.success(u.is_active ? 'Deactivated' : 'Reactivated'); reload(); } catch (e) { toast.error(e.message); } };
  return (<>
    {pending.length > 0 && <div className="notice">{pending.length} RM login(s) were created automatically from names in the NJ report. Click “Issue password” next to each so they can sign in, and check their branch.</div>}
    <DataTable title="People" sub={`${data.filter((u) => u.is_active).length} active`}
      actions={<><label className="chk"><input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /> Show inactive</label><button className="btn btn-sm" onClick={() => setModal({ k: 'sheet' })}><FileDown />Sign-in sheet</button><button className="btn btn-gold btn-sm" onClick={() => setModal({ k: 'user' })}>+ Add person</button></>}
      rows={data} initialSort={{ key: 'auto_created', dir: 'desc' }}
      cols={[
        { key: 'full_name', label: 'Name', sort: true, render: (u) => <><b>{u.full_name}</b> {u.auto_created && <span className="bdg bdg-amb">needs password</span>}<div className="small muted">@{u.username}</div></> },
        { key: 'role', label: 'Role', sort: true, nowrap: true, render: (u) => roleName(u.role) },
        { key: 'branch_name', label: 'Branch', sort: true }, { key: 'manager_name', label: 'Reports to' },
        { key: 'last_login_at', label: 'Last sign-in', nowrap: true, render: (u) => ago(u.last_login_at) },
        { key: 'is_active', label: '', render: (u) => (u.is_active ? (u.must_change_password ? <Status s="pending" text="first sign-in" /> : <Status s="live" text="active" />) : <Status s="cancelled" text="inactive" />) },
        { key: 'auto_created', label: '', sort: true, render: (u) => (
          <div style={{ display: 'flex', gap: 4 }}>
            <button className="btn btn-ghost btn-xs" onClick={() => setModal({ k: 'user', u })}>Edit</button>
            <button className="btn btn-ghost btn-xs" onClick={() => setModal({ k: 'reset', u })}><KeyRound />Issue password</button>
            <button className="btn btn-ghost btn-xs" onClick={() => toggle(u)}>{u.is_active ? 'Deactivate' : 'Reactivate'}</button>
          </div>) },
      ]} />
    {modal?.k === 'user' && <UserModal user={modal.u} branches={branches} managers={managers} onClose={() => setModal(null)} onSaved={reload} />}
    {modal?.k === 'sheet' && <LoginSheet people={data} onClose={() => setModal(null)} onDone={reload} />}
    {modal?.k === 'reset' && <ResetModal user={modal.u} onClose={() => setModal(null)} onSaved={reload} />}
  </>);
}
