// Thin fetch wrapper. Handles auth header, JSON, and session expiry in one place.
const KEY = 'sangam.token';
export const token = { get: () => sessionStorage.getItem(KEY), set: (t) => sessionStorage.setItem(KEY, t), clear: () => sessionStorage.removeItem(KEY) };

export class ApiError extends Error {
  constructor(status, message, details) { super(message); this.status = status; this.details = details; }
}

let onExpired = () => {};
export const setExpiredHandler = (fn) => { onExpired = fn; };

export async function api(method, path, body) {
  const headers = {};
  const t = token.get();
  if (t) headers.Authorization = `Bearer ${t}`;
  let payload;
  if (body instanceof FormData) payload = body;
  else if (body !== undefined) { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
  const res = await fetch(path, { method, headers, body: payload });
  const json = await res.json().catch(() => ({}));
  if (res.status === 401 && path !== '/api/auth/login') { token.clear(); onExpired(); }
  if (!res.ok) throw new ApiError(res.status, json.error || `Request failed (${res.status})`, json.details);
  return json;
}

export const get = (p, q) => {
  const qs = q ? `?${new URLSearchParams(Object.entries(q).filter(([, v]) => v !== undefined && v !== '' && v !== null))}` : '';
  return api('GET', p + qs);
};
export const post = (p, b) => api('POST', p, b);
export const patch = (p, b) => api('PATCH', p, b);
export const put = (p, b) => api('PUT', p, b);
export const del = (p) => api('DELETE', p);
