// GitHub Pages version: the full interface with sign-in by email and password.
// First visit: create the administrator account. Then: sign-in page. Administrators add employees
// from Settings and get a temporary password for each. Accounts and data stay in this browser
// (there is no server on GitHub Pages); for several devices use the hosted version (see README).
import { installMockRuntime, resetDb } from './mock-runtime.js';
import * as accounts from './accounts.js';
import { setEmbedHooks } from '../public/js/lib/api.js';

const SESSION_KEY = 'univo-session';
const root = document.getElementById('root');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const $ = (s) => document.querySelector(s);

// Older versions of this page kept sample data; it is removed so the platform starts empty.
for (const k of ['univo-demo-db', 'univo-demo-person']) { localStorage.removeItem(k); sessionStorage.removeItem(k); }

function card(inner) {
  root.innerHTML = `<div class="auth"><div class="auth-card"><div class="brand"><span class="brand-mark">ع</span>Univo CRM</div>${inner}</div></div>`;
}
function form(id, handler) {
  const f = document.getElementById(id);
  f.querySelector('input')?.focus();
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = f.querySelector('.err');
    const btn = f.querySelector('button[type=submit]');
    err.textContent = '';
    btn.disabled = true;
    try { await handler(Object.fromEntries(new FormData(f))); } catch (ex) { err.textContent = ex.message; } finally { btn.disabled = false; }
  });
}
const storageNote = '<p class="rs" style="white-space:normal;margin:0">الحسابات والبيانات تنحفظ في هذا المتصفح. للاستخدام من أكثر من جهاز استخدم النسخة المستضافة على خادم.</p>';

function setup() {
  card(`<h2>إنشاء حساب المدير</h2>
    <p class="rs" style="white-space:normal;margin:0">أول مرة تفتح المنصة. أنشئ حساب مدير النظام، وبعدها تضيف موظفينك من الإعدادات.</p>
    <form id="setupForm" novalidate>
      <label>الاسم<input name="name" autocomplete="name" required></label>
      <label>البريد الإلكتروني<input name="email" type="email" dir="ltr" autocomplete="username" required></label>
      <label>كلمة المرور<input name="p1" type="password" dir="ltr" autocomplete="new-password" required></label>
      <label>تأكيد كلمة المرور<input name="p2" type="password" dir="ltr" autocomplete="new-password" required></label>
      <span class="rs" style="white-space:normal">8 أحرف أو أكثر، فيها حروف وأرقام.</span>
      <div class="err" role="alert"></div>
      <button class="btn pri block" type="submit">إنشاء الحساب والدخول</button>
    </form>${storageNote}`);
  form('setupForm', async (v) => {
    if (v.p1 !== v.p2) throw new Error('كلمتا المرور غير متطابقتين');
    resetDb();
    const { id } = await accounts.create({ name: v.name, email: v.email, password: v.p1, owner: true });
    sessionStorage.setItem(SESSION_KEY, id);
    location.reload();
  });
}

let failures = 0, lockedUntil = 0;
function login(message = '') {
  card(`<h2>تسجيل الدخول</h2>
    ${message ? `<div class="ok-msg">${esc(message)}</div>` : ''}
    <form id="loginForm" novalidate>
      <label>البريد الإلكتروني<input name="email" type="email" dir="ltr" autocomplete="username" required></label>
      <label>كلمة المرور<input name="password" type="password" dir="ltr" autocomplete="current-password" required></label>
      <div class="err" role="alert"></div>
      <button class="btn pri block" type="submit">دخول</button>
    </form>
    <p class="rs" style="white-space:normal;margin:0">نسيت كلمة المرور؟ اطلب من مدير النظام كلمة مرور مؤقتة من الإعدادات، الموظفين.</p>`);
  form('loginForm', async (v) => {
    if (Date.now() < lockedUntil) throw new Error('محاولات كثيرة. انتظر دقيقة وحاول مرة ثانية');
    if (!v.email || !v.password) throw new Error('اكتب البريد وكلمة المرور');
    const a = await accounts.verify(v.email, v.password);
    if (!a) {
      if (++failures >= 5) { lockedUntil = Date.now() + 60000; failures = 0; }
      throw new Error('البريد الإلكتروني أو كلمة المرور غير صحيحة');
    }
    sessionStorage.setItem(SESSION_KEY, a.id);
    location.reload();
  });
}

function changeTemp(account) {
  card(`<h2>اختر كلمة مرور جديدة</h2>
    <p class="rs" style="white-space:normal;margin:0">هلا ${esc(account.name)}، هذا أول دخول لك أو تم تعيين كلمة مرور مؤقتة لحسابك.</p>
    <form id="tempForm" novalidate>
      <label>كلمة المرور الجديدة<input name="p1" type="password" dir="ltr" autocomplete="new-password" required></label>
      <label>تأكيد كلمة المرور<input name="p2" type="password" dir="ltr" autocomplete="new-password" required></label>
      <span class="rs" style="white-space:normal">8 أحرف أو أكثر، فيها حروف وأرقام.</span>
      <div class="err" role="alert"></div>
      <button class="btn pri block" type="submit">حفظ والدخول</button>
    </form>`);
  form('tempForm', async (v) => {
    if (v.p1 !== v.p2) throw new Error('كلمتا المرور غير متطابقتين');
    await accounts.setPassword(account.id, v.p1);
    location.reload();
  });
}

(async () => {
  document.documentElement.dir = 'rtl';
  document.documentElement.lang = 'ar';
  if (!accounts.list().length) { setup(); return; }
  const me = accounts.find(sessionStorage.getItem(SESSION_KEY));
  if (!me) { sessionStorage.removeItem(SESSION_KEY); login(sessionStorage.getItem('univo-msg') || ''); sessionStorage.removeItem('univo-msg'); return; }
  if (me.mustChange) { changeTemp(me); return; }

  const people = accounts.list().map((a) => ({ id: a.id, name: a.name, email: a.email, owner: a.owner }));
  installMockRuntime({ people, me: people.find((p) => p.id === me.id) });
  window.claude.accounts = {
    async create({ email, name }) { const r = await accounts.create({ email, name }); people.push({ id: r.id, name, email: email.toLowerCase() }); return r; },
    reset: (id) => accounts.reset(id),
    changePassword: (id, cur, next) => accounts.changePassword(id, cur, next),
  };
  setEmbedHooks({
    passwords: true,
    signOut() { sessionStorage.removeItem(SESSION_KEY); sessionStorage.removeItem('amali-signed-out'); sessionStorage.setItem('univo-msg', 'تم تسجيل الخروج.'); location.reload(); },
  });
  await import('../artifact/backend.js');
  await import('../public/js/main.js');
})();
