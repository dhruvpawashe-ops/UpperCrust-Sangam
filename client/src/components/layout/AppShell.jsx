// Page frame: sidebar, header (serif title, Back / Home, + New, alerts) and the scrolling canvas.
// Inside a Hub (a page with tabs) the shell is already drawn, so a nested AppShell renders only its content.
import { createContext, useContext, useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, Home, Menu } from 'lucide-react';
import { useAuth } from '../../lib/auth';
import Sidebar from './Sidebar';
import Notifications from './Notifications';
import CommandPalette from './CommandPalette';
import QuickAdd from './QuickAdd';
import Welcome from './Welcome';

export const Embedded = createContext(false);
const HOMES = ['/today', '/command', '/'];
const GUIDE_SEEN = 'sangam_guide_seen';

export default function AppShell({ title, subtitle, actions, children }) {
  const embedded = useContext(Embedded);
  if (embedded) {
    return (<>
      {actions && <div className="toolbar emb-acts">{actions}</div>}
      {children}
    </>);
  }
  return <Frame title={title} subtitle={subtitle} actions={actions}>{children}</Frame>;
}

function Frame({ title, subtitle, actions, children }) {
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [jump, setJump] = useState(false);
  const [welcome, setWelcome] = useState(() => { try { return !localStorage.getItem(GUIDE_SEEN); } catch { return false; } });
  const isHome = HOMES.includes(location.pathname);

  useEffect(() => { document.title = `${title || 'Sangam'} · Sangam`; }, [title]);
  useEffect(() => {
    const k = (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setJump(true); } };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);
  const closeWelcome = () => { setWelcome(false); try { localStorage.setItem(GUIDE_SEEN, '1'); } catch { /* private mode */ } };

  return (
    <div className="app">
      <Sidebar mobileOpen={mobileOpen} onCloseMobile={() => setMobileOpen(false)} onJump={() => setJump(true)} onHelp={() => navigate('/help')} />
      <div className={`mob-overlay${mobileOpen ? ' show' : ''}`} onClick={() => setMobileOpen(false)} />
      <main className="main">
        <header className="pg-hdr">
          <button className="hdr-btn sq mob-menu-btn" data-tour="menu" onClick={() => setMobileOpen(true)} aria-label="Open menu"><Menu /></button>
          <div style={{ minWidth: 0, flex: 1 }}>
            <h1 className="pg-title">{title}</h1>
            {subtitle && <div className="pg-sub">{subtitle}</div>}
          </div>
          <div className="pg-hdr-right">
            {!isHome && (<>
              <button className="hdr-btn hide-sm" onClick={() => navigate(-1)}><ArrowLeft />Back</button>
              <button className="hdr-btn sq hide-sm" onClick={() => navigate('/')} title="Home"><Home /></button>
            </>)}
            {actions}
            {user && <QuickAdd />}
            <Notifications />
          </div>
        </header>
        <div className="pg">
          {actions && <div className="pg-acts">{actions}</div>}
          {children}
        </div>
      </main>
      {jump && <CommandPalette onClose={() => setJump(false)} />}
      {welcome && user && <Welcome onClose={closeWelcome} />}
    </div>
  );
}
