// Sangam sign-in: a dark "confluence" panel (two rivers meeting) beside a light form.
import { useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowRight, CalendarCheck, Eye, EyeOff, KeyRound, LifeBuoy, Lock, PhoneCall, User } from 'lucide-react';
import { useAuth } from '../lib/auth';
import Logo from '../components/layout/Logo';

const POINTS = [
  [PhoneCall, 'Know exactly who to call today, and why'],
  [CalendarCheck, 'Meet every client, every quarter — on record'],
  [LifeBuoy, 'Tickets to operations and colleagues, on time'],
];

function Rivers() {
  return (
    <svg className="lg-rivers" viewBox="0 0 560 600" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <path d="M-20 80 C 160 120, 230 230, 300 360 S 360 560, 380 640" stroke="rgba(212,168,69,.35)" strokeWidth="2" />
      <path d="M-20 80 C 160 120, 230 230, 300 360 S 360 560, 380 640" stroke="#d4a845" strokeWidth="2" className="flow" />
      <path d="M600 60 C 440 130, 360 240, 300 360" stroke="rgba(111,165,151,.35)" strokeWidth="2" />
      <path d="M600 60 C 440 130, 360 240, 300 360" stroke="#6fa597" strokeWidth="2" className="flow" />
      <path d="M600 260 C 470 280, 380 310, 300 360" stroke="rgba(243,227,181,.22)" strokeWidth="1.5" />
      <circle cx="300" cy="360" r="5" fill="#f0cf6c" />
      <circle cx="300" cy="360" r="16" fill="none" stroke="rgba(240,207,108,.25)" />
    </svg>
  );
}

export default function Login() {
  const { user, loading, signIn, changePassword } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [form, setForm] = useState({ username: '', password: '', current: '', next: '' });
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  if (!loading && user && !user.mustChangePassword) return <Navigate to={location.state?.from || '/'} replace />;
  const setPw = !!user?.mustChangePassword;
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const submit = async (e) => {
    e.preventDefault(); setErr(''); setBusy(true);
    try {
      if (setPw) { await changePassword(form.current, form.next); navigate('/', { replace: true }); }
      else await signIn(form.username.trim(), form.password);
    } catch (ex) { setErr(ex.message); } finally { setBusy(false); }
  };
  const eye = <button type="button" className="lg-eye" onClick={() => setShow((s) => !s)} aria-label={show ? 'Hide password' : 'Show password'}>{show ? <EyeOff size={17} /> : <Eye size={17} />}</button>;

  return (
    <div className="lg">
      <div className="lg-card">
        <div className="lg-left">
          <Rivers />
          <div className="lg-brand"><img src="/uppercrust.svg" alt="UpperCrust — The Wealth Company" style={{ width: 220 }} /></div>
          <div>
            <div className="lg-head">Where every client relationship <em>comes together.</em></div>
            <ul className="lg-points">{POINTS.map(([Icon, t]) => <li key={t}><Icon />{t}</li>)}</ul>
          </div>
          <div className="lg-foot">Mutual fund distribution CRM · built on your NJ Business Insight data</div>
        </div>
        <div className="lg-right">
          <form className="lg-form" onSubmit={submit} noValidate>
            <div className="lg-app"><Logo size={34} /><span>Sangam</span></div>
            <div className="lg-welcome">{setPw ? 'Set your password' : 'Sign in'}</div>
            <div className="lg-hint">{setPw ? 'Choose a password only you know — at least 10 characters with letters and numbers.' : 'Use the username your admin gave you.'}</div>
            {err && <div className="lg-err" role="alert"><AlertCircle size={16} />{err}</div>}
            {setPw ? (<>
              <label className="flbl" htmlFor="cur">Temporary password</label>
              <div className="lg-inp"><Lock /><input id="cur" type="password" autoComplete="current-password" value={form.current} onChange={set('current')} autoFocus /></div>
              <label className="flbl" htmlFor="nxt">New password</label>
              <div className="lg-inp"><KeyRound /><input id="nxt" type={show ? 'text' : 'password'} autoComplete="new-password" value={form.next} onChange={set('next')} />{eye}</div>
            </>) : (<>
              <label className="flbl" htmlFor="u">Username</label>
              <div className="lg-inp"><User /><input id="u" type="text" autoComplete="username" placeholder="e.g. manoj@uppercrustwealth.com" value={form.username} onChange={set('username')} autoFocus /></div>
              <label className="flbl" htmlFor="p">Password</label>
              <div className="lg-inp"><Lock /><input id="p" type={show ? 'text' : 'password'} autoComplete="current-password" value={form.password} onChange={set('password')} />{eye}</div>
            </>)}
            <button className="lg-btn" type="submit" disabled={busy}>{busy ? 'Please wait…' : setPw ? 'Save and continue' : 'Sign in'}{!busy && <ArrowRight size={17} />}</button>
            <div className="lg-note">Forgot your password? Ask your admin to issue a new one.</div>
          </form>
        </div>
      </div>
    </div>
  );
}
