// Einheitlicher Aufruf der Schnittstellen. Bei 401 wird die Anmeldung zurückgesetzt.
export class ApiError extends Error {
  constructor(status, message, data = null) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

// Kennung der offenen Akte. Der Server lehnt ab, wenn in diesem Browser inzwischen ein anderes Konto oder eine andere Akte offen ist.
let person = null;
export const setPerson = (id) => { person = id; };

export async function api(path, opts = {}) {
  const isForm = opts.body instanceof FormData;
  const headers = { ...(opts.body && !isForm ? { 'content-type': 'application/json' } : {}), ...(person && { 'x-person': String(person) }), ...(opts.headers || {}) };
  const res = await fetch(path, { credentials: 'same-origin', ...opts, headers });
  if (res.status === 401 && !['/api/me', '/api/login', '/api/passkey/login', '/api/password/forgot', '/api/password/recover'].includes(path)) {
    window.dispatchEvent(new Event('session-ended'));
  }
  if (res.ok && opts.blob) return res.blob();
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  if (res.status === 409 && data?.record_changed) window.dispatchEvent(new Event('record-changed'));
  if (res.status === 428) window.dispatchEvent(new Event('ai-consent-missing')); // Zustimmung zur KI fehlt (privacy.jsx)
  if (!res.ok) throw new ApiError(res.status, (data && data.error) || `Fehler ${res.status}`, data);
  return data;
}

export const post = (path, body) => api(path, { method: 'POST', body: JSON.stringify(body) });
export const put = (path, body) => api(path, { method: 'PUT', body: JSON.stringify(body) });
export const patch = (path, body) => api(path, { method: 'PATCH', body: JSON.stringify(body) });
export const del = (path) => api(path, { method: 'DELETE' });

export const esc = (s) => String(s ?? '');

export function fmtDate(d) {
  if (!d) return 'ohne Datum';
  const [y, m, t] = String(d).slice(0, 10).split('-');
  return y && m && t ? `${t}.${m}.${y}` : String(d);
}
