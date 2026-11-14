import { openDb } from '../src/db/index.js';
import { createMailer } from '../src/lib/mailer.js';
import { createContext, createApp } from '../src/app.js';
import { createScheduler } from '../src/services/scheduler.js';

/** Starts the full app on a random port with an in-memory database and a capturing mailer. */
export async function startTestServer() {
  const config = {
    port: 0, appUrl: 'http://localhost', dbFile: ':memory:', isProduction: false, secureCookies: false,
    sessionDays: 1, reminderMinutes: 60, timezone: 'Asia/Riyadh', trustProxy: false, smtp: { from: 'test@local' },
  };
  const db = openDb(':memory:');
  const mailer = createMailer({ smtp: config.smtp, mode: 'memory' });
  const ctx = createContext({ db, config, mailer });
  const scheduler = createScheduler({ db, notifier: ctx.notifier, config });
  const server = createApp(ctx).listen(0);
  await new Promise((r) => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  ctx.config.appUrl = base;
  return {
    base, db, ctx, mailer, scheduler,
    close: () => new Promise((r) => server.close(r)),
    createUser: (opts) => ctx.auth.createUser(opts),
  };
}

/** Minimal API client that keeps its own session cookie, like one browser. */
export function client(base) {
  let cookie = '';
  async function call(method, path, body, { appHeader = true } = {}) {
    const headers = { 'Content-Type': 'application/json' };
    if (appHeader) headers['X-Requested-With'] = 'amali';
    if (cookie) headers.Cookie = cookie;
    const res = await fetch(base + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    let data = null;
    try { data = await res.json(); } catch { /* non-JSON */ }
    return { status: res.status, data };
  }
  return {
    get: (p) => call('GET', p),
    post: (p, b, o) => call('POST', p, b ?? {}, o),
    patch: (p, b) => call('PATCH', p, b),
    put: (p, b) => call('PUT', p, b ?? {}),
    del: (p) => call('DELETE', p),
    login: (email, password) => call('POST', '/api/auth/login', { email, password }),
    get cookie() { return cookie; },
  };
}
