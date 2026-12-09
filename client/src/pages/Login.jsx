// Sangam sign-in: one light card — the UpperCrust wordmark, two lines, and the form.
import { useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowRight, Eye, EyeOff, KeyRound, Lock, User } from 'lucide-react';
import { useAuth } from '../lib/auth';

// Two streams — sky and marigold — draw themselves in and meet: the confluence Sangam is named for.
function Rivers() {
  return (
    <svg className="lg-rivers" viewBox="0 0 1200 800" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <path className="r1" pathLength="1" d="M-40 140 C 240 170, 420 300, 600 430" />
      <path className="r2" pathLength="1" d="M1240 110 C 980 170, 780 300, 600 430" />
      <path className="r3" pathLength="1" d="M600 430 C 650 560, 760 700, 820 860" />
      <circle className="meet" cx="600" cy="430" r="6" />
      <circle className="ripple" cx="600" cy="430" r="6" />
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
      <div className="lg-blob b1" aria-hidden="true" /><div className="lg-blob b2" aria-hidden="true" />
      <Rivers />
      <div className="lg-card">
        <form className="lg-form" onSubmit={submit} noValidate>
          <img src="/uppercrust.svg" alt="UpperCrust — The Wealth Company" className="lg-logo" />
          <h1 className="lg-welcome">{setPw ? 'Set your password' : 'Welcome to Sangam'}</h1>
          <p className="lg-hint">{setPw ? 'At least 10 characters, with letters and numbers.' : 'Every client, every product, one place.'}</p>
            {err && <div className="lg-err" role="alert"><AlertCircle size={16} />{err}</div>}
            {setPw ? (<>
              <label className="flbl" htmlFor="cur">Temporary password</label>
              <div className="lg-inp"><Lock /><input id="cur" type="password" autoComplete="current-password" value={form.current} onChange={set('current')} autoFocus /></div>
              <label className="flbl" htmlFor="nxt">New password</label>
              <div className="lg-inp"><KeyRound /><input id="nxt" type={show ? 'text' : 'password'} autoComplete="new-password" value={form.next} onChange={set('next')} />{eye}</div>
            </>) : (<>
              <label className="flbl" htmlFor="u">Username</label>
              <div className="lg-inp"><User /><input id="u" type="text" autoComplete="username" placeholder="name@uppercrustwealth.com" value={form.username} onChange={set('username')} autoFocus /></div>
              <label className="flbl" htmlFor="p">Password</label>
              <div className="lg-inp"><Lock /><input id="p" type={show ? 'text' : 'password'} autoComplete="current-password" value={form.password} onChange={set('password')} />{eye}</div>
            </>)}
            <button className="lg-btn" type="submit" disabled={busy}>{busy ? 'Please wait…' : setPw ? 'Save and continue' : 'Sign in'}{!busy && <ArrowRight size={17} />}</button>
          <div className="lg-note">Forgot your password? Ask your admin.</div>
        </form>
      </div>
    </div>
  );
}
