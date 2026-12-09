import { useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { useLocation, useNavigate } from 'react-router-dom';
import { ChevronDown, HelpCircle, LogOut, Search, UserCog } from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../../lib/auth';
import { roleName } from '../../lib/formatters';
import { FEATURED, NAV, visible } from './nav';

const KEY = 'sangam_closed_groups';

export default function Sidebar({ mobileOpen, onCloseMobile, onJump, onHelp }) {
  const auth = useAuth();
  const { user, signOut } = auth;
  const location = useLocation();
  const navigate = useNavigate();
  const [closed, setClosed] = useState(() => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; } });
  const toggle = (g) => setClosed((c) => { const n = { ...c, [g]: !c[g] }; try { localStorage.setItem(KEY, JSON.stringify(n)); } catch { /* private mode */ } return n; });
  const [badges, setBadges] = useState({});
  useEffect(() => {
    const load = () => api.get('/api/tickets/summary').then((r) => setBadges({ tickets: r.for_me })).catch(() => {});
    load(); const t = setInterval(load, 60_000); return () => clearInterval(t);
  }, [location.pathname]);
  const go = (href) => { navigate(href); onCloseMobile?.(); };
  const active = (href) => location.pathname === href || location.pathname.startsWith(`${href}/`);
  const Item = ({ i }) => (
    <div className={`si${active(i.href) ? ' on' : ''}`} onClick={() => go(i.href)} role="link" tabIndex={0} title={i.hint}
      onKeyDown={(e) => { if (e.key === 'Enter') go(i.href); }}>
      <i.icon /><span>{i.label}</span>{i.dot && <span className="si-dot" />}{i.badge && badges[i.badge] > 0 && <span className="si-count">{badges[i.badge]}</span>}
    </div>
  );

  return (
    <aside className={`sb${mobileOpen ? ' open' : ''}`}>
      <div className="sb-brand"><img src="/uppercrust.svg" alt="UpperCrust — The Wealth Company" className="sb-logo" /><span className="sb-app">Sangam</span></div>
      <div className="sb-jump" data-tour="jump" onClick={onJump} role="button" tabIndex={0}><Search size={17} />Jump to…<kbd>Ctrl+K</kbd></div>
      <nav className="sb-nav">
        {FEATURED.filter((i) => visible(i, auth)).map((i) => <Item key={i.href} i={i} />)}
        <div className="sb-sep" />
        {NAV.map(({ group, items }) => {
          const shown = items.filter((i) => visible(i, auth));
          if (!shown.length) return null;
          return (
            <div key={group}>
              <div className={`sb-grp${closed[group] ? ' closed' : ''}`} onClick={() => toggle(group)}>{group}<ChevronDown size={15} /></div>
              {!closed[group] && shown.map((i) => <Item key={i.href} i={i} />)}
            </div>
          );
        })}
      </nav>
      <div className="sb-bot">
        <div className="sb-actions">
          <button className="sb-out" onClick={() => { signOut(); toast.success('Signed out'); navigate('/login'); }}><LogOut size={16} />Sign out</button>
          <button className="sb-ico" title="Help and FAQs" data-tour="help" onClick={onHelp}><HelpCircle size={17} /></button>
          <button className="sb-ico" title="My account" onClick={() => go('/account')}><UserCog size={17} /></button>
        </div>
        <div className="sb-me" onClick={() => go('/account')}>
          <span className="avatar">{(user?.fullName || '?').charAt(0).toUpperCase()}</span>
          <div><div className="n">{user?.fullName}</div><div className="r">{roleName(user?.role)}</div></div>
        </div>
      </div>
    </aside>
  );
}
