// Sign-in and first-password screens — same design as Saarthi's login.
import { html, raw, mount, $ } from './dom.js';

const QUOTES = [
  { q: 'The stock market transfers money from the impatient to the patient.', a: 'Warren Buffett' },
  { q: 'In investing, what is comfortable is rarely profitable.', a: 'Robert Arnott' },
  { q: 'Price is what you pay. Value is what you get.', a: 'Warren Buffett' },
  { q: 'Risk comes from not knowing what you are doing.', a: 'Warren Buffett' },
  { q: 'Behind every stock is a company. Find out what it is doing.', a: 'Peter Lynch' },
  { q: 'Compound interest is the eighth wonder of the world.', a: 'Albert Einstein' },
  { q: 'Know what you own, and know why you own it.', a: 'Peter Lynch' },
  { q: 'The most important quality for an investor is temperament, not intellect.', a: 'Warren Buffett' },
  { q: 'An investment in knowledge pays the best interest.', a: 'Benjamin Franklin' },
];
const WORDS = ['Client', 'Family', 'Goal', 'Journey'];
let timers = [];
let raf = 0;

function stop() { timers.forEach(clearInterval); timers = []; cancelAnimationFrame(raf); }

function constellation(cv) {
  const ctx = cv.getContext('2d');
  const nodes = Array.from({ length: 110 }, () => ({ x: Math.random(), y: Math.random(), vx: (Math.random() - 0.5) * 0.00018,
    vy: (Math.random() - 0.5) * 0.00015, r: Math.random() * 1.4 + 0.3, a: Math.random() * 0.3 + 0.06, p: Math.random() * 6.28, s: Math.random() * 0.02 + 0.01 }));
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const draw = () => {
    const W = cv.width = cv.offsetWidth; const H = cv.height = cv.offsetHeight;
    ctx.clearRect(0, 0, W, H);
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const dx = (nodes[i].x - nodes[j].x) * W; const dy = (nodes[i].y - nodes[j].y) * H;
        const d = Math.hypot(dx, dy);
        if (d < 95) { ctx.strokeStyle = `rgba(148,108,22,${0.03 * (1 - d / 95)})`; ctx.lineWidth = 0.5; ctx.beginPath(); ctx.moveTo(nodes[i].x * W, nodes[i].y * H); ctx.lineTo(nodes[j].x * W, nodes[j].y * H); ctx.stroke(); }
      }
    }
    for (const n of nodes) {
      n.p += n.s; n.x = (n.x + n.vx + 1.1) % 1.1 - 0.05; n.y = (n.y + n.vy + 1.1) % 1.1 - 0.05;
      ctx.beginPath(); ctx.arc(n.x * W, n.y * H, n.r, 0, 6.28); ctx.fillStyle = `rgba(148,110,24,${n.a * (0.7 + 0.3 * Math.sin(n.p))})`; ctx.fill();
    }
    if (!reduce) raf = requestAnimationFrame(draw);
  };
  draw();
}

const EYE = '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>';

function frame(formHtml) {
  const quote = QUOTES[Math.floor(Math.random() * QUOTES.length)];
  return html`<div class="lg"><canvas aria-hidden="true"></canvas>
    <div class="lg-card">
      <div class="lg-left">
        <svg style="top:0;right:0;width:300px;height:300px;opacity:.15" viewBox="0 0 300 300"><circle cx="300" cy="0" r="170" fill="none" stroke="#a07820"/><circle cx="300" cy="0" r="110" fill="none" stroke="#a07820" stroke-width=".6"/><circle cx="300" cy="0" r="230" fill="none" stroke="#a07820" stroke-width=".4"/></svg>
        <svg style="bottom:0;left:0;width:200px;height:200px;opacity:.10" viewBox="0 0 200 200"><circle cx="0" cy="200" r="130" fill="none" stroke="#a07820" stroke-width=".8"/><circle cx="0" cy="200" r="80" fill="none" stroke="#a07820" stroke-width=".4"/></svg>
        <div class="lg-brand"><div class="lg-mark">S</div><div><div class="lg-firm">Uppercrust Wealth</div><div class="lg-name">Sangam</div></div></div>
        <div><div class="lg-head">Bespoke Solution for</div>
          <div class="lg-head">Bespoke <span class="lg-word" id="lg-word">${WORDS[0]}</span>.</div><div class="lg-rule"></div></div>
        <div class="lg-quote" id="lg-quote"><div class="q">“${quote.q}”</div><div class="a">— ${quote.a}</div></div>
      </div>
      <div class="lg-right">${formHtml}</div>
    </div></div>`;
}

function animate(root) {
  stop();
  constellation(root.querySelector('canvas'));
  let w = 0; let q = 0;
  const word = $('#lg-word', root); const qt = $('#lg-quote', root);
  timers.push(setInterval(() => { word.style.opacity = 0; setTimeout(() => { w = (w + 1) % WORDS.length; word.textContent = WORDS[w]; word.style.opacity = 1; }, 300); }, 2400));
  timers.push(setInterval(() => {
    qt.style.opacity = 0;
    setTimeout(() => { q = (q + 1) % QUOTES.length; qt.querySelector('.q').textContent = `“${QUOTES[q].q}”`; qt.querySelector('.a').textContent = `— ${QUOTES[q].a}`; qt.style.opacity = 1; }, 480);
  }, 6000));
}

function wireEye(root) {
  const eye = root.querySelector('.lg-eye');
  if (eye) eye.addEventListener('click', () => { const i = eye.previousElementSibling; i.type = i.type === 'password' ? 'text' : 'password'; });
}

export function renderLogin(root, { error, onSubmit }) {
  mount(root, frame(html`<form class="lg-form" novalidate>
    <div class="lg-welcome">Welcome back</div><div class="lg-hint">Sign in to your Sangam workspace</div>
    ${error ? html`<div class="lg-err" role="alert">${error}</div>` : ''}
    <label class="lg-lbl" for="lg-u">Username</label>
    <div class="lg-inp"><span class="ico">◉</span><input id="lg-u" name="username" autocomplete="username" placeholder="your username" required></div>
    <label class="lg-lbl" for="lg-p">Password</label>
    <div class="lg-inp"><span class="ico">🔒</span><input id="lg-p" name="password" type="password" autocomplete="current-password" placeholder="••••••••" required>
      <button type="button" class="lg-eye" aria-label="Show password" tabindex="-1">${raw(EYE)}</button></div>
    <button class="lg-btn" type="submit">Sign in to Sangam →</button>
    <div class="lg-foot">Sangam MF CRM · Uppercrust Wealth<small>🔒 AES-256 · Session-protected</small></div>
  </form>`));
  animate(root);
  wireEye(root);
  const form = root.querySelector('form');
  form.username.focus();
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const b = form.querySelector('.lg-btn'); b.disabled = true; b.textContent = 'Signing in…';
    await onSubmit({ username: form.username.value.trim(), password: form.password.value });
  });
}

export function renderSetPassword(root, { error, onSubmit }) {
  mount(root, frame(html`<form class="lg-form" novalidate>
    <div class="lg-welcome">Choose your password</div><div class="lg-hint">At least 10 characters, with letters and numbers.</div>
    ${error ? html`<div class="lg-err" role="alert">${error}</div>` : ''}
    <label class="lg-lbl" for="lg-c">Temporary password</label>
    <div class="lg-inp"><span class="ico">🔒</span><input id="lg-c" name="currentPassword" type="password" autocomplete="current-password"></div>
    <label class="lg-lbl" for="lg-n">New password</label>
    <div class="lg-inp"><span class="ico">🔑</span><input id="lg-n" name="newPassword" type="password" autocomplete="new-password">
      <button type="button" class="lg-eye" aria-label="Show password" tabindex="-1">${raw(EYE)}</button></div>
    <button class="lg-btn" type="submit">Save password →</button>
  </form>`));
  animate(root);
  wireEye(root);
  const form = root.querySelector('form');
  form.currentPassword.focus();
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    await onSubmit({ currentPassword: form.currentPassword.value, newPassword: form.newPassword.value });
  });
}

export const stopLoginAnimation = stop;
