import { html, raw, $, on, formData } from './dom.js';
import { label } from './format.js';
import { get } from '../api.js';

// ── Toasts ─────────────────────────────
export function toast(msg, kind = '') {
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.textContent = msg;
  $('#toasts').appendChild(el);
  setTimeout(() => el.remove(), kind === 'err' ? 7000 : 3500);
}
export const toastError = (e) => toast(e?.message || 'Something went wrong', 'err');

// ── Modal with a form. Resolves with submit result, or null when cancelled. ──
export function modal({ title, body, submitLabel = 'Save', wide = false, onSubmit }) {
  return new Promise((resolve) => {
    const ov = document.createElement('div');
    ov.className = 'overlay';
    ov.innerHTML = String(html`<div class="modal ${wide ? 'wide' : ''}" role="dialog" aria-modal="true" aria-label="${title}">
      <h2>${title}</h2>
      <form novalidate>${body}
        <div class="notice bad" data-err hidden></div>
        <div class="foot">
          <button type="button" class="btn" data-act="cancel">Cancel</button>
          ${onSubmit ? html`<button type="submit" class="btn primary">${submitLabel}</button>` : ''}
        </div>
      </form></div>`);
    document.body.appendChild(ov);
    const form = $('form', ov);
    const close = (v) => { ov.remove(); document.removeEventListener('keydown', esc); resolve(v); };
    const esc = (e) => { if (e.key === 'Escape') close(null); };
    document.addEventListener('keydown', esc);
    on(ov, 'click', '[data-act="cancel"]', () => close(null));
    ov.addEventListener('mousedown', (e) => { if (e.target === ov) close(null); });
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = $('button[type="submit"]', form);
      btn.disabled = true;
      try { close(await onSubmit(formData(form), form)); }
      catch (err) {
        const box = $('[data-err]', form);
        box.hidden = false; box.textContent = err.message;
        btn.disabled = false;
      }
    });
    const first = $('input, select, textarea', form);
    if (first) first.focus();
  });
}

export const confirmBox = (title, text, submitLabel = 'Confirm') =>
  modal({ title, body: html`<p>${text}</p>`, submitLabel, onSubmit: async () => true });

// ── Form field helpers ─────────────────
export const field = (lbl, input) => html`<div class="field"><label>${lbl}${input}</label></div>`;
export function select(name, options, value, { blank, required } = {}) {
  return html`<select name="${name}" ${required ? raw('required') : ''}>
    ${blank !== undefined ? html`<option value="">${blank}</option>` : ''}
    ${options.map((o) => {
      const [v, t] = Array.isArray(o) ? o : [o, label(o)];
      return html`<option value="${v}" ${String(v) === String(value ?? '') ? raw('selected') : ''}>${t}</option>`;
    })}</select>`;
}

// ── Badges ─────────────────────────────
export const tierBadge = (t) => (t ? html`<span class="b tier-${t}">${label(t)}</span>` : '');
const STATUS_CLS = {
  open: 'warn', in_progress: 'gold', pending_client: '', pending_amc: '', resolved: 'ok', closed: 'ok', cancelled: '',
  converted: 'ok', lost: 'bad', expired: '', dismissed: '', done: 'ok', won: 'ok', validated: 'gold', committed: 'ok',
  rejected: 'bad', reverted: 'bad', discarded: '',
};
export const statusBadge = (s) => html`<span class="b ${STATUS_CLS[s] ?? ''}">${label(s)}</span>`;
export const verificationBadge = (v) => ({ pending: html`<span class="b warn">To verify</span>`,
  verified: html`<span class="b ok">Verified</span>`, flagged: html`<span class="b bad">Flagged</span>` }[v] || '');
export const priDot = (p) => html`<span class="pri p${p}" title="Priority ${p}"></span>`;
export const priBadge = (p) => html`<span class="b ${{ critical: 'bad', high: 'warn', medium: 'gold' }[p] || ''}">${label(p)}</span>`;

// ── Table ──────────────────────────────
// cols: [{ key, label, render?(row), cls?, sort? }]
export function table(cols, rows, { rowAttr, sort, empty = 'Nothing here yet.' } = {}) {
  if (!rows.length) return html`<div class="empty">${empty}</div>`;
  return html`<div class="table-wrap"><table>
    <thead><tr>${cols.map((c) => html`<th class="${c.cls || ''} ${c.sort ? 'sortable' : ''} ${sort && c.sort === sort ? 'sorted' : ''}"
      ${c.sort ? raw(`data-sort="${c.sort}"`) : ''}>${c.label}</th>`)}</tr></thead>
    <tbody>${rows.map((r) => html`<tr ${rowAttr ? raw(rowAttr(r)) : ''}>${cols.map((c) =>
      html`<td class="${c.cls || ''}">${c.render ? c.render(r) : r[c.key]}</td>`)}</tr>`)}</tbody>
  </table></div>`;
}

export function pager({ page, pageSize, total }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  return html`<div class="pager"><span>${total} total · page ${page} of ${pages}</span>
    <button class="btn sm" data-page="${page - 1}" ${page <= 1 ? raw('disabled') : ''}>Previous</button>
    <button class="btn sm" data-page="${page + 1}" ${page >= pages ? raw('disabled') : ''}>Next</button></div>`;
}

export const empty = (text, action = '') => html`<div class="empty"><p>${text}</p>${action}</div>`;

export const progress = (pctVal) => {
  const p = Math.max(0, Math.min(100, pctVal ?? 0));
  const cls = pctVal === null ? '' : pctVal >= 100 ? 'ok' : pctVal < 40 ? 'bad' : '';
  return html`<div class="bar ${cls}"><i style="width:${p}%"></i></div>`;
};

// ── Investor picker (type-ahead) ────────
export function investorPicker(name = 'investorId', selected) {
  return html`<div class="field"><label>Investor
    <input type="search" data-inv-search placeholder="Type a name…" autocomplete="off" value="${selected?.name || ''}">
    <select name="${name}" data-inv-select>${selected ? html`<option value="${selected.id}" selected>${selected.name}</option>` : html`<option value="">— none —</option>`}</select>
  </label></div>`;
}
export function wireInvestorPicker(root) {
  const input = root.querySelector('[data-inv-search]');
  const sel = root.querySelector('[data-inv-select]');
  if (!input) return;
  let t;
  input.addEventListener('input', () => {
    clearTimeout(t);
    t = setTimeout(async () => {
      if (input.value.trim().length < 2) return;
      const r = await get('/api/investors', { q: input.value.trim(), pageSize: 20 });
      sel.innerHTML = String(html`${r.rows.map((i) => html`<option value="${i.id}">${i.name} — ${i.household || ''} (${i.rm_name || 'unassigned'})</option>`)}`)
        || '<option value="">No match</option>';
    }, 250);
  });
}
