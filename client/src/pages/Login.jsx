// Sangam sign-in: the UpperCrust wordmark, the tagline and the form on one light card, with two streams meeting above it.
// Signing in plays a short bloom from the button before the app opens; a wrong password gently shakes the card.
import { useRef, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowRight, Eye, EyeOff, KeyRound, Lock, User } from 'lucide-react';
import { useAuth } from '../lib/auth';
import Rivers from '../components/login/Rivers';
import Bloom from '../components/login/Bloom';

const BLOOM_MS = 700;
const reduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export default function Login() {
  const { user, loading, signIn, changePassword } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [form, setForm] = useState({ username: '', password: '', current: '', next: '' });
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [focus, setFocus] = useState(null);
  const [shake, setShake] = useState(false);
  const [bloom, setBloom] = useState(null); // where the success bloom starts; holds the page until it has played
  const stage = useRef(null);
  const card = useRef(null);
  const btn = useRef(null);

  if (!loading && user && !user.mustChangePassword && !bloom && !busy) return <Navigate to={location.state?.from || '/'} replace />;
  const setPw = !!user?.mustChangePassword;
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const submit = async (e) => {
    e.preventDefault(); setErr(''); setBusy(true);
    try {
      if (setPw) await changePassword(form.current, form.next);
      else await signIn(form.username.trim(), form.password);
      const r = btn.current?.getBoundingClientRect();
      if (r && !reduced()) {
        setBloom({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
        await new Promise((ok) => { setTimeout(ok, BLOOM_MS); });
      }
      navigate(setPw ? '/' : location.state?.from || '/', { replace: true });
    } catch (ex) {
      setErr(ex.message); setShake(true); setTimeout(() => setShake(false), 450);
    } finally { setBusy(false); }
  };
  const on = (k) => ({ onFocus: () => setFocus(k), onBlur: () => setFocus(null) });
  const eye = <button type="button" className="lg-eye" onClick={() => setShow((s) => !s)} aria-label={show ? 'Hide password' : 'Show password'}>{show ? <EyeOff size={17} /> : <Eye size={17} />}</button>;

  return (
    <div className="lg" ref={stage}>
      <div className="lg-blob b1" aria-hidden="true" /><div className="lg-blob b2" aria-hidden="true" />
      <Rivers stageRef={stage} cardRef={card} focus={focus} busy={busy} />
      <div className={`lg-card${shake ? ' shake' : ''}${bloom ? ' leave' : ''}`} ref={card}>
        <form className="lg-form" onSubmit={submit} noValidate>
          <img src="/uppercrust.svg" alt="UpperCrust — The Wealth Company" className="lg-logo" />
          <h1 className="lg-welcome">{setPw ? 'Set your password' : 'Welcome to Sangam'}</h1>
          <p className="lg-hint">{setPw ? 'At least 10 characters, with letters and numbers.' : 'Serve every client like your only one.'}</p>
            {err && <div className="lg-err" role="alert"><AlertCircle size={16} />{err}</div>}
            {setPw ? (<>
              <label className="flbl" htmlFor="cur">Temporary password</label>
              <div className="lg-inp u"><Lock /><input id="cur" type="password" autoComplete="current-password" value={form.current} onChange={set('current')} {...on('u')} autoFocus /></div>
              <label className="flbl" htmlFor="nxt">New password</label>
              <div className="lg-inp p"><KeyRound /><input id="nxt" type={show ? 'text' : 'password'} autoComplete="new-password" value={form.next} onChange={set('next')} {...on('p')} />{eye}</div>
            </>) : (<>
              <label className="flbl" htmlFor="u">Username</label>
              <div className="lg-inp u"><User /><input id="u" type="text" autoComplete="username" placeholder="name@uppercrustwealth.com" value={form.username} onChange={set('username')} {...on('u')} autoFocus /></div>
              <label className="flbl" htmlFor="p">Password</label>
              <div className="lg-inp p"><Lock /><input id="p" type={show ? 'text' : 'password'} autoComplete="current-password" value={form.password} onChange={set('password')} {...on('p')} />{eye}</div>
            </>)}
            <button className={`lg-btn${busy ? ' busy' : ''}`} type="submit" disabled={busy || !!bloom} ref={btn}>{busy ? 'Signing in…' : setPw ? 'Save and continue' : 'Sign in'}{!busy && <ArrowRight size={17} />}</button>
          <div className="lg-note">Forgot your password? Ask your admin.</div>
        </form>
      </div>
      <Bloom from={bloom} />
    </div>
  );
}
