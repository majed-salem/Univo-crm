/** JSON API client. Every mutation carries the app header the server requires (CSRF guard). */
export class ApiError extends Error {
  constructor(status, message, code) { super(message); this.status = status; this.code = code; }
}

let onUnauthorized = () => {};

const WS_KEY = 'amali-workspace';
/** The workspace this browser is working in (sent with every request). */
export function workspaceId() { try { return localStorage.getItem(WS_KEY) || ''; } catch { return ''; } }
export function setWorkspaceId(id) { try { localStorage.setItem(WS_KEY, id); } catch { /* storage unavailable */ } }
export const setUnauthorizedHandler = (fn) => { onUnauthorized = fn; };

/**
 * Optional in-page backend. The hosted server is the default; the claude.ai page build installs a
 * transport that answers the same API from the page's own database. transport(method, path, body) → { status, data }.
 */
let transport = null;
export const setTransport = (fn) => { transport = fn; };
/** True when running inside the claude.ai page (sign-in is the Claude account; no email sending). */
export const isEmbedded = () => !!transport;
/**
 * Hooks an in-page build can provide: { signOut() } replaces the sign-out screen,
 * { passwords: true } means accounts there have passwords (shows password controls).
 */
let hooks = {};
export const setEmbedHooks = (h) => { hooks = h || {}; };
export const embedHooks = () => hooks;
/** Password features (change password, reset an employee's password) are available. */
export const hasPasswords = () => !transport || !!hooks.passwords;

async function send(method, path, body) {
  if (transport) return transport(method, path, body);
  const res = await fetch(`/api${path}`, {
      method,
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'amali', ...(workspaceId() ? { 'X-Workspace': workspaceId() } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
  });
  let data = null;
  try { data = await res.json(); } catch { /* empty body */ }
  return { status: res.status, data };
}

export async function api(method, path, body) {
  let r;
  try {
    r = await send(method, path, body);
  } catch {
    throw new ApiError(0, 'تعذّر الاتصال بالخادم. تحقق من الإنترنت وحاول مرة ثانية');
  }
  const { status, data } = r;
  if (status >= 400) {
    const err = new ApiError(status, data?.error || 'صار خطأ غير متوقع', data?.code);
    if (status === 401 && !path.startsWith('/auth/')) onUnauthorized(err);
    if (status === 403 && data?.code === 'must_change_password') onUnauthorized(err);
    throw err;
  }
  return data;
}

export const get = (p) => api('GET', p);
export const post = (p, b = {}) => api('POST', p, b);
export const patch = (p, b) => api('PATCH', p, b);
export const put = (p, b = {}) => api('PUT', p, b);
export const del = (p) => api('DELETE', p);
