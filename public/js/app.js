import { api, get, post, token, setExpiredHandler } from './api.js';
import { session, can } from './state.js';
import { html, mount, $, on } from './ui/dom.js';
import { toastError } from './ui/components.js';
import { ago, roleName } from './ui/format.js';
import { renderLogin, renderSetPassword, stopLoginAnimation } from './ui/login.js';

// route → page module. Nav entries have a group; detail routes don't.
const ROUTES = [
  { path: 'head', title: 'Command centre', sub: 'Everything happening in the business', mod: 'head', icon: '⚡', featured: true, perm: 'head.view' },
  { path: '', title: 'Today', sub: 'Your book and what to do first', mod: 'dashboard', group: 'Work', icon: '◉' },
  { path: 'opportunities', title: 'Action centre', sub: 'Who to call and why', mod: 'opportunities', group: 'Work', icon: '◆', perm: 'sales.work' },
  { path: 'reviews', title: 'Quarterly reviews', sub: 'Meet every client once a quarter', mod: 'reviews', group: 'Work', icon: '◷', perm: 'sales.work' },
  { path: 'tasks', title: 'Tasks', sub: 'Follow-ups and assigned work', mod: 'tasks', group: 'Work', icon: '☑' },
  { path: 'leads', title: 'Leads', sub: 'Prospects in the pipeline', mod: 'leads', group: 'Work', icon: '✦', perm: 'sales.work' },
  { path: 'tickets', title: 'Service desk', sub: 'Client requests handled by operations', mod: 'tickets', group: 'Work', icon: '⧉' },
  { path: 'investors', title: 'Investors', sub: 'Every client and family', mod: 'investors', group: 'Clients', icon: '◈', perm: 'investors.read' },
  { path: 'crosssell', title: 'Cross-sell', sub: 'Products each client does not have yet', mod: 'crosssell', group: 'Clients', icon: '⬡', perm: 'sales.work' },
  { path: 'performance', title: 'My performance', sub: 'Your results over any period', mod: 'performance', group: 'Performance', icon: '📈', perm: 'sales.work' },
  { path: 'contests', title: 'Contests', sub: 'Sales competitions and standings', mod: 'contests', group: 'Performance', icon: '🏆', perm: ['sales.work', 'contests.manage'] },
  { path: 'team', title: 'Team scorecard', sub: 'Book and discipline by RM', mod: 'team', group: 'Performance', icon: '⚖', perm: 'analytics.team' },
  { path: 'targets', title: 'Targets', sub: 'Monthly targets against actuals', mod: 'targets', group: 'Performance', icon: '◎', perm: 'sales.work' },
  { path: 'ops', title: 'Operations', sub: 'Service levels and workload', mod: 'ops', group: 'Performance', icon: '⚙', perm: ['analytics.ops', 'analytics.team'] },
  { path: 'activity', title: 'Activity log', sub: 'Who did what, as it happens', mod: 'activity', group: 'Admin', icon: '👁', perm: 'head.view' },
  { path: 'imports', title: 'NJ data imports', sub: 'Weekly Business Insight Report', mod: 'imports', group: 'Admin', icon: '⊕', perm: ['imports.view', 'imports.manage'] },
  { path: 'admin', title: 'Team & settings', sub: 'People, codes, SLAs, questionnaire', mod: 'admin', group: 'Admin', icon: '🛠', perm: 'users.manage' },
  { path: 'audit', title: 'Audit trail', sub: 'Every change, sign-in and PAN reveal', mod: 'audit', group: 'Admin', icon: '🧾', perm: 'audit.read' },
  { path: 'investors/:id', mod: 'investor', perm: 'investors.read' },
  { path: 'households/:id', mod: 'household', perm: 'investors.read' },
  { path: 'tickets/:id', mod: 'ticket' },
  { path: 'reviews/new/:investorId', mod: 'review-new', perm: 'sales.work' },
  { path: 'reviews/:id', mod: 'review', perm: 'sales.work' },
  { path: 'contests/:id', mod: 'contest', perm: ['sales.work', 'contests.manage'] },
  { path: 'account', title: 'My account', sub: 'Password and sessions', mod: 'account' },
];

const allowed = (r) => !r.perm || [].concat(r.perm).some(can);
const GROUPS_KEY = 'sangam.closedGroups';
const closedGroups = () => { try { return JSON.parse(localStorage.getItem(GROUPS_KEY) || '{}'); } catch { return {}; } };

function match(hash) {
  const path = hash.replace(/^#\/?/, '').split('?')[0];
  for (const r of ROUTES) {
    const rp = r.path.split('/'); const pp = path.split('/');
    if (rp.length !== pp.length) continue;
    const params = {};
    if (rp.every((seg, i) => (seg.startsWith(':') ? (pp[i] !== '' && (params[seg.slice(1)] = decodeURIComponent(pp[i]), true)) : seg === pp[i]))) {
      return { route: r, params };
    }
  }
  return null;
}

export const query = () => Object.fromEntries(new URLSearchParams(location.hash.split('?')[1] || ''));
export const go = (path) => { location.hash = `#/${path}`; };

function shell() {
  const groups = {};
  ROUTES.filter((r) => r.group && allowed(r)).forEach((r) => { (groups[r.group] ||= []).push(r); });
  const featured = ROUTES.filter((r) => r.featured && allowed(r));
  const closed = closedGroups();
  const u = session.user;
  return html`<div class="app">
    <aside class="sb" id="side">
      <button class="mob-close" data-act="menu" aria-label="Close menu">✕</button>
      <div class="sb-logo"><div class="sb-logo-row"><div class="sb-mark">S</div>
        <div><div class="sb-firm">Uppercrust Wealth</div><div class="sb-name">Sangam</div></div></div>
        <span class="sb-tag">MF Distribution CRM</span></div>
      <nav class="sb-nav" aria-label="Main">
        ${featured.map((r) => html`<a class="si featured" href="#/${r.path}" data-nav="${r.path}"><span class="si-ico">${r.icon}</span>${r.title}</a>`)}
        ${Object.entries(groups).map(([g, rs]) => html`
          <button class="sb-grp ${closed[g] ? 'closed' : ''}" data-grp="${g}" aria-expanded="${closed[g] ? 'false' : 'true'}">${g}<span class="sb-arrow">▼</span></button>
          <div class="sb-grp-items">${rs.map((r) => html`<a class="si" href="#/${r.path}" data-nav="${r.path}"><span class="si-ico">${r.icon}</span><span>${r.title}</span></a>`)}</div>`)}
      </nav>
      <div class="sb-bot">
        <div class="sb-user">${u.fullName}<small>${roleName(u.role)}</small></div>
        <a class="si" href="#/account" data-nav="account" style="padding:6px 2px;min-height:0"><span class="si-ico">◌</span>My account</a>
        <button class="sb-signout" data-act="logout"><span style="opacity:.5;font-size:14px">↩</span> Sign out</button>
        ${can('imports.manage') ? html`<a class="sb-upload" href="#/imports">⊕ Upload NJ report</a>` : ''}
      </div>
    </aside>
    <div id="mob-overlay" data-act="menu"></div>
    <main class="main">
      <header class="pg-hdr">
        <div class="pg-hdr-left">
          <button class="mob-menu-btn" data-act="menu" aria-label="Open menu">☰</button>
          <div style="min-width:0;flex:1"><div class="pg-title" id="pg-title">Sangam</div><div class="pg-sub" id="pg-sub"></div></div>
        </div>
        <div class="pg-hdr-right">
          <button class="hdr-btn" data-act="back" id="hdr-back" title="Go back">← Back</button>
          <a class="hdr-btn hdr-home" href="#/" id="hdr-home" title="Today">⌂</a>
          ${can('investors.read') ? html`<input class="hdr-search" type="search" placeholder="Find investor or family…" data-global-search aria-label="Find investor">` : ''}
          <button class="hdr-btn" data-act="bell" aria-label="Alerts">🔔 Alerts<span class="hdr-dot" id="bell-dot" hidden></span></button>
        </div>
        <div class="drop" id="drop" hidden></div>
      </header>
      <div class="pg" id="page"></div>
    </main></div>`;
}

let current = null;
async function route() {
  if (!session.user) return;
  const m = match(location.hash || '#/');
  const page = $('#page');
  $('#side')?.classList.remove('open');
  $('#drop').hidden = true;
  const isHome = !m || m.route.path === '' || m.route.path === 'head';
  $('#hdr-back').hidden = isHome; $('#hdr-home').hidden = isHome;
  if (!m || !allowed(m.route)) {
    $('#pg-title').textContent = 'Page not found'; $('#pg-sub').textContent = '';
    mount(page, html`<div class="empty"><p>This page doesn't exist or you don't have access to it.</p><a class="btn" href="#/">Back to Today</a></div>`);
    return;
  }
  document.querySelectorAll('[data-nav]').forEach((a) => {
    const on = a.dataset.nav === m.route.path || (m.route.path.includes('/') && a.dataset.nav === m.route.path.split('/')[0]);
    a.classList.toggle('on', on);
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  const token_ = Symbol('nav'); current = token_;
  $('#pg-title').textContent = m.route.title || '…'; $('#pg-sub').textContent = m.route.sub || '';
  mount(page, html`<div class="empty"><span class="spin"></span></div>`);
  try {
    const mod = await import(`./pages/${m.route.mod}.js`);
    if (current !== token_) return;
    const fresh = page.cloneNode(false); page.replaceWith(fresh); // drop old listeners
    fresh.scrollTop = 0;
    await mod.render(fresh, m.params);
    // Detail pages name themselves in their <h1>; it moves into the header bar.
    const h1 = fresh.querySelector('.head h1');
    const title = h1?.textContent.trim() || m.route.title || 'Sangam';
    $('#pg-title').textContent = title;
    if (!m.route.title) $('#pg-sub').textContent = '';
    document.title = `${title} · Sangam`;
  } catch (e) {
    if (current === token_) mount($('#page'), html`<div class="notice bad">${e.message}</div>`);
  }
}

async function loadNotifications(open) {
  try {
    const n = await get('/api/notifications');
    const dot = $('#bell-dot');
    if (dot) { dot.hidden = !n.unread; dot.textContent = n.unread > 99 ? '99+' : n.unread; }
    if (!open) return;
    const drop = $('#drop');
    mount(drop, html`<div class="drop-head"><h3>Alerts</h3>${n.items.length ? html`<a href="#" data-act="readall">Mark all read</a>` : ''}</div>
      ${n.items.length ? n.items.map((x) => html`<div class="n ${x.is_read ? '' : 'unread'}" data-id="${x.id}" data-link="${x.link || ''}" tabindex="0">
        <div>${x.title}</div>${x.body ? html`<div class="small muted">${x.body}</div>` : ''}
        <div class="small muted">${ago(x.created_at)}</div></div>`) : html`<div class="empty">You're all caught up.</div>`}`);
    drop.hidden = false;
  } catch { /* the bell is non-critical */ }
}

function wireShell(root) {
  on(root, 'click', '[data-act="logout"]', () => { token.clear(); location.hash = '#/'; location.reload(); });
  on(root, 'click', '[data-act="menu"]', () => $('#side').classList.toggle('open'));
  on(root, 'click', '[data-act="back"]', () => history.back());
  on(root, 'click', '[data-grp]', (e, b) => {
    const c = closedGroups(); c[b.dataset.grp] = !c[b.dataset.grp];
    localStorage.setItem(GROUPS_KEY, JSON.stringify(c));
    b.classList.toggle('closed', c[b.dataset.grp]); b.setAttribute('aria-expanded', String(!c[b.dataset.grp]));
  });
  on(root, 'click', '[data-act="bell"]', () => { const d = $('#drop'); if (!d.hidden) d.hidden = true; else loadNotifications(true); });
  on(root, 'click', '[data-act="readall"]', async (e) => { e.preventDefault(); await post('/api/notifications/read', { ids: 'all' }); loadNotifications(true); });
  on(root, 'click', '.drop .n', async (e, t) => {
    await post('/api/notifications/read', { ids: [t.dataset.id] }).catch(() => {});
    $('#drop').hidden = true;
    if (t.dataset.link) location.hash = t.dataset.link;
    loadNotifications(false);
  });
  const s = root.querySelector('[data-global-search]');
  if (s) s.addEventListener('keydown', (e) => { if (e.key === 'Enter' && s.value.trim()) go(`investors?q=${encodeURIComponent(s.value.trim())}`); });
}

function showLogin(error) {
  renderLogin($('#root'), { error, onSubmit: async (creds) => {
    try {
      const r = await api('POST', '/api/auth/login', creds);
      token.set(r.token);
      boot();
    } catch (err) { showLogin(err.message); }
  } });
}

function showSetPassword(error) {
  renderSetPassword($('#root'), { error, onSubmit: async (d) => {
    try { const r = await post('/api/auth/change-password', d); token.set(r.token); boot(); } catch (err) { showSetPassword(err.message); }
  } });
}

let poll;
async function boot() {
  if (!token.get()) return showLogin();
  try {
    const me = await get('/api/auth/me');
    session.user = me.user; session.permissions = me.permissions;
    if (me.user.mustChangePassword) return showSetPassword();
    session.directory = await get('/api/org/directory');
  } catch { return showLogin(); }
  stopLoginAnimation();
  const root = $('#root');
  mount(root, shell());
  wireShell(root);
  if (!location.hash || location.hash === '#/') { if (can('head.view') && ['head', 'admin'].includes(session.user.role)) location.hash = '#/head'; }
  await route();
  loadNotifications(false);
  clearInterval(poll);
  poll = setInterval(() => loadNotifications(false), 60_000);
}

setExpiredHandler(() => { session.user = null; showLogin('Your session ended. Please sign in again.'); });
window.addEventListener('hashchange', route);
window.addEventListener('unhandledrejection', (e) => toastError(e.reason));
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { const d = document.getElementById('drop'); if (d) d.hidden = true; } });
boot();
