// Fetch wrapper for the Sangam API (same origin). Token lives in localStorage like Saarthi.
const TOKEN = 'sangam_token';

export const token = {
  get: () => localStorage.getItem(TOKEN),
  set: (t) => localStorage.setItem(TOKEN, t),
  clear: () => localStorage.removeItem(TOKEN),
};

export class ApiError extends Error {
  constructor(status, message, details) { super(message); this.status = status; this.details = details; }
}

async function request(method, path, body) {
  const headers = {};
  const t = token.get();
  if (t) headers.Authorization = `Bearer ${t}`;
  let payload;
  if (body instanceof FormData) payload = body;
  else if (body !== undefined) { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
  const res = await fetch(path, { method, headers, body: payload });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && path !== '/api/auth/login') {
    token.clear();
    window.dispatchEvent(new Event('sangam-logout'));
  }
  if (!res.ok) throw new ApiError(res.status, data.error || `Request failed (${res.status})`, data.details);
  return data;
}

const qs = (q) => {
  if (!q) return '';
  const p = new URLSearchParams(Object.entries(q).filter(([, v]) => v !== undefined && v !== null && v !== ''));
  const s = p.toString();
  return s ? `?${s}` : '';
};

export const api = {
  get: (p, q) => request('GET', p + qs(q)),
  post: (p, b) => request('POST', p, b),
  patch: (p, b) => request('PATCH', p, b),
  put: (p, b) => request('PUT', p, b),
  del: (p) => request('DELETE', p),
};

// Save a response as a file in the browser.
function saveBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const fileName = (res, fallback) => {
  const m = /filename\*=UTF-8''([^;]+)/.exec(res.headers.get('Content-Disposition') || '');
  return m ? decodeURIComponent(m[1]) : fallback;
};

// Turn the rows of a table into an Excel file (the server builds it and records the export).
export async function exportExcel(name, columns, rows) {
  const res = await fetch('/api/exports', { method: 'POST', headers: { Authorization: `Bearer ${token.get()}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, columns, rows }) });
  if (!res.ok) { const d = await res.json().catch(() => ({})); throw new Error(d.error || 'Export failed'); }
  saveBlob(await res.blob(), fileName(res, `${name}.xlsx`));
}

// Authenticated file download (CSV exports, attachments, server-built Excel).
export async function download(path, q, filename) {
  const res = await fetch(path + qs(q), { headers: { Authorization: `Bearer ${token.get()}` } });
  if (!res.ok) throw new Error('Download failed');
  saveBlob(await res.blob(), fileName(res, filename));
}

// A signed-in file as a temporary in-page address, for showing images (ticket photos) inline.
export async function blobUrl(path) {
  const res = await fetch(path, { headers: { Authorization: `Bearer ${token.get()}` } });
  if (!res.ok) throw new Error('Could not load the file');
  return URL.createObjectURL(await res.blob());
}
