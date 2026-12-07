import { post, token } from '../api.js';
import { session } from '../state.js';
import { html, mount, on } from '../ui/dom.js';
import { roleName } from '../ui/format.js';
import { toast } from '../ui/components.js';

export async function render(el) {
  const u = session.user;
  mount(el, html`<div class="head"><div><h1>My account</h1><p class="lede">${u.fullName} · ${roleName(u.role)}</p></div></div>
    <div class="grid g2"><div class="panel"><h2>Change password</h2>
      <form data-pw><div class="notice bad" data-err hidden></div>
        <div class="field"><label>Current password<input type="password" name="currentPassword" autocomplete="current-password"></label></div>
        <div class="field"><label>New password<input type="password" name="newPassword" autocomplete="new-password"></label></div>
        <button class="btn primary">Change password</button></form></div>
      <div class="panel"><h2>Sessions</h2><p class="muted">Lost a phone or signed in somewhere public? Sign out on every device.</p>
        <button class="btn danger" data-act="all">Sign out everywhere</button></div></div>`);
  on(el, 'submit', '[data-pw]', async (e, f) => {
    e.preventDefault();
    try { const r = await post('/api/auth/change-password', { currentPassword: f.currentPassword.value, newPassword: f.newPassword.value }); token.set(r.token); f.reset(); toast('Password changed'); }
    catch (err) { const b = f.querySelector('[data-err]'); b.hidden = false; b.textContent = err.message; }
  });
  on(el, 'click', '[data-act="all"]', async () => { await post('/api/auth/logout-all'); token.clear(); location.reload(); });
}
