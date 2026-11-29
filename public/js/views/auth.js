// Sign-in, forgotten password, reset link and the forced change of a temporary password.
import { $, esc, icon } from '../lib/dom.js';
import * as api from '../lib/api.js';

const brand = `<div class="brand"><span class="brand-mark">${icon('whatsapp')}</span>عملائي</div>`;
const card = (inner) => `<div class="auth"><div class="auth-card">${brand}${inner}</div></div>`;

function bindForm(id, handler) {
  const form = $(`#${id}`);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = form.querySelector('.err');
    const btn = form.querySelector('button[type=submit]');
    err.textContent = '';
    btn.disabled = true;
    try { await handler(Object.fromEntries(new FormData(form))); } catch (ex) { err.textContent = ex.message; } finally { btn.disabled = false; }
  });
}

export function showLogin(root, { onSuccess, message = '' }) {
  root.innerHTML = card(`<h2>تسجيل الدخول</h2>
    ${message ? `<div class="ok-msg">${esc(message)}</div>` : ''}
    <form id="loginForm" novalidate>
      <label>البريد الإلكتروني<input name="email" type="email" dir="ltr" autocomplete="username" required></label>
      <label>كلمة المرور<input name="password" type="password" dir="ltr" autocomplete="current-password" required></label>
      <div class="err" role="alert"></div>
      <button class="btn pri block" type="submit">دخول</button>
    </form>
    <button class="link" type="button" id="toForgot">نسيت كلمة المرور؟</button>`);
  $('#loginForm [name=email]').focus();
  $('#toForgot').addEventListener('click', () => showForgot(root, { onSuccess }));
  bindForm('loginForm', async (v) => {
    if (!v.email || !v.password) throw new Error('اكتب البريد وكلمة المرور');
    const r = await api.post('/auth/login', { email: v.email, password: v.password });
    onSuccess(r);
  });
}

export function showForgot(root, { onSuccess }) {
  root.innerHTML = card(`<h2>نسيت كلمة المرور</h2>
    <p class="rs" style="white-space:normal;margin:0">اكتب بريدك، ونرسل لك رابط لتعيين كلمة مرور جديدة.</p>
    <form id="forgotForm" novalidate>
      <label>البريد الإلكتروني<input name="email" type="email" dir="ltr" autocomplete="username" required></label>
      <div class="err" role="alert"></div>
      <button class="btn pri block" type="submit">إرسال الرابط</button>
    </form>
    <button class="link" type="button" id="toLogin">رجوع لتسجيل الدخول</button>`);
  $('#toLogin').addEventListener('click', () => showLogin(root, { onSuccess }));
  bindForm('forgotForm', async (v) => {
    if (!v.email) throw new Error('اكتب البريد الإلكتروني');
    await api.post('/auth/forgot', { email: v.email });
    showLogin(root, { onSuccess, message: 'إذا كان البريد مسجّل عندنا، بيوصلك رابط خلال دقائق. الرابط صالح لمدة ساعة.' });
  });
}

export function showReset(root, token, { onDone }) {
  root.innerHTML = card(`<h2>تعيين كلمة مرور جديدة</h2>
    <form id="resetForm" novalidate>
      <label>كلمة المرور الجديدة<input name="p1" type="password" dir="ltr" autocomplete="new-password" required></label>
      <label>تأكيد كلمة المرور<input name="p2" type="password" dir="ltr" autocomplete="new-password" required></label>
      <span class="rs" style="white-space:normal">8 أحرف أو أكثر، فيها حروف وأرقام.</span>
      <div class="err" role="alert"></div>
      <button class="btn pri block" type="submit">حفظ</button>
    </form>`);
  bindForm('resetForm', async (v) => {
    if (v.p1 !== v.p2) throw new Error('كلمتا المرور غير متطابقتين');
    await api.post('/auth/reset', { token, newPassword: v.p1 });
    history.replaceState(null, '', '/');
    onDone('تم تعيين كلمة المرور. سجّل دخولك الآن.');
  });
}

export function showChangeTemp(root, { onDone }) {
  root.innerHTML = card(`<h2>اختر كلمة مرور جديدة</h2>
    <p class="rs" style="white-space:normal;margin:0">هذا أول دخول لك، أو تم تعيين كلمة مرور مؤقتة لحسابك. اختر كلمة مرور خاصة فيك.</p>
    <form id="tempForm" novalidate>
      <label>كلمة المرور المؤقتة<input name="current" type="password" dir="ltr" autocomplete="current-password" required></label>
      <label>كلمة المرور الجديدة<input name="p1" type="password" dir="ltr" autocomplete="new-password" required></label>
      <label>تأكيد كلمة المرور<input name="p2" type="password" dir="ltr" autocomplete="new-password" required></label>
      <span class="rs" style="white-space:normal">8 أحرف أو أكثر، فيها حروف وأرقام.</span>
      <div class="err" role="alert"></div>
      <button class="btn pri block" type="submit">حفظ والدخول</button>
    </form>`);
  bindForm('tempForm', async (v) => {
    if (v.p1 !== v.p2) throw new Error('كلمتا المرور غير متطابقتين');
    await api.post('/auth/change-password', { currentPassword: v.current, newPassword: v.p1 });
    onDone();
  });
}

/**
 * claude.ai page build: people sign in with their Claude account, so this screen confirms who is
 * signing in, or explains why they cannot enter (not added to the team) or that they signed out.
 */
export function showClaudeGate(root, { reason, message = '', onEnter }) {
  const msg = {
    signed_out: 'تم تسجيل الخروج من المنصة في هذا المتصفح.',
    not_member: 'حسابك غير مضاف لفريق المنصة. اطلب من مدير النظام يضيفك من الإعدادات، الموظفين والصلاحيات.',
    no_identity: 'ما قدرنا نتعرف على حسابك. سجّل دخولك في Claude ثم افتح الرابط مرة ثانية.',
    loading: 'جارٍ التحقق من حسابك…',
  }[reason] || message;
  const canEnter = reason === 'signed_out';
  root.innerHTML = card(`<h2>تسجيل الدخول</h2>
    ${msg ? `<div class="${canEnter ? 'ok-msg' : 'note'}">${esc(msg)}</div>` : ''}
    <p class="rs" style="white-space:normal;margin:0">الدخول لهذه النسخة يكون بحسابك في Claude، والمنصة تعرفك تلقائياً.</p>
    ${canEnter ? '<button class="btn pri block" id="gateEnter">الدخول إلى المنصة</button>' : ''}
    ${api.embedHooks().signOut ? '<button class="link" type="button" id="gateOut">رجوع لتسجيل الدخول</button>' : ''}`);
  $('#gateEnter')?.addEventListener('click', onEnter);
  $('#gateOut')?.addEventListener('click', () => api.embedHooks().signOut());
}
