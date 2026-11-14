import { Router } from 'express';
import { asyncRoute, unauthorized, badRequest } from '../../lib/errors.js';
import { parseBody } from '../../lib/validate.js';
import { emailLayout, escapeHtml } from '../../lib/mailer.js';
import { SESSION_COOKIE, parseCookies, requireAuth } from '../../middleware/auth.js';
import { createRateLimiter } from '../../middleware/rateLimit.js';
import { checkPasswordStrength } from './service.js';

const LOGIN_FAILED = 'البريد الإلكتروني أو كلمة المرور غير صحيحة';

export function authRoutes({ db, config, mailer, auth }) {
  const r = Router();
  const loginLimiter = createRateLimiter({ max: 8, windowMs: 15 * 60000, message: 'محاولات كثيرة. حاول بعد {minutes} دقيقة' });
  const forgotLimiter = createRateLimiter({ max: 5, windowMs: 60 * 60000, message: 'طلبات كثيرة. حاول بعد {minutes} دقيقة' });

  const setCookie = (res, token, expires) => res.cookie(SESSION_COOKIE, token, {
    httpOnly: true, sameSite: 'lax', secure: config.secureCookies, expires, path: '/',
  });

  r.post('/login', asyncRoute(async (req, res) => {
    const { email, password } = parseBody(req.body, {
      email: { type: 'string', label: 'البريد الإلكتروني', required: true },
      password: { type: 'string', label: 'كلمة المرور', required: true, max: 200 },
    });
    const key = `${req.ip}|${email.toLowerCase()}`;
    loginLimiter.check(key);
    const row = auth.findByEmail(email);
    if (!auth.verify(row, password)) throw unauthorized(LOGIN_FAILED);
    loginLimiter.reset(key);
    const { token, expires } = auth.createSession(row.id, req);
    setCookie(res, token, expires);
    res.json({ ok: true, mustChangePassword: !!row.must_change_password });
  }));

  r.post('/logout', (req, res) => {
    const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
    if (token) auth.destroySession(token);
    res.clearCookie(SESSION_COOKIE, { path: '/' });
    res.json({ ok: true });
  });

  // Answers 200 either way so the sign-in screen does not log an error on first load.
  r.get('/me', (req, res) => res.json({ user: req.user || null }));

  r.post('/change-password', requireAuth, asyncRoute(async (req, res) => {
    const { currentPassword, newPassword } = parseBody(req.body, {
      currentPassword: { type: 'string', label: 'كلمة المرور الحالية', required: true, max: 200 },
      newPassword: { type: 'string', label: 'كلمة المرور الجديدة', required: true, max: 200 },
    });
    const row = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
    if (!auth.verify(row, currentPassword)) throw badRequest('كلمة المرور الحالية غير صحيحة');
    if (currentPassword === newPassword) throw badRequest('اختر كلمة مرور مختلفة عن الحالية');
    checkPasswordStrength(newPassword);
    auth.setPassword(req.user.id, newPassword);
    auth.destroyAllSessions(req.user.id, parseCookies(req.headers.cookie)[SESSION_COOKIE]);
    res.json({ ok: true });
  }));

  // Always answers the same way so the endpoint cannot be used to discover which emails exist.
  r.post('/forgot', asyncRoute(async (req, res) => {
    const { email } = parseBody(req.body, { email: { type: 'string', label: 'البريد الإلكتروني', required: true } });
    forgotLimiter.check(req.ip);
    const row = auth.findByEmail(email);
    if (row && row.active) {
      const token = auth.createResetToken(row.id);
      const url = `${config.appUrl}/reset-password?token=${encodeURIComponent(token)}`;
      mailer.send({
        to: row.email,
        subject: 'إعادة تعيين كلمة المرور',
        text: `هلا ${row.name}\nلإعادة تعيين كلمة المرور افتح الرابط (صالح لمدة ساعة):\n${url}\nإذا ما طلبت هذا، تجاهل الرسالة.`,
        html: emailLayout({ title: 'إعادة تعيين كلمة المرور', body: `هلا ${escapeHtml(row.name)}،<br>اضغط الزر لتعيين كلمة مرور جديدة. الرابط صالح لمدة ساعة.<br>إذا ما طلبت هذا، تجاهل الرسالة.`, actionUrl: url, actionLabel: 'تعيين كلمة مرور جديدة' }),
      }).catch((e) => console.error('[mail] reset failed:', e.message));
    }
    res.json({ ok: true });
  }));

  r.post('/reset', asyncRoute(async (req, res) => {
    const { token, newPassword } = parseBody(req.body, {
      token: { type: 'string', label: 'الرابط', required: true, max: 200 },
      newPassword: { type: 'string', label: 'كلمة المرور الجديدة', required: true, max: 200 },
    });
    checkPasswordStrength(newPassword);
    const userId = auth.consumeResetToken(token);
    if (!userId) throw badRequest('الرابط منتهي أو مستخدم من قبل. اطلب رابط جديد');
    auth.setPassword(userId, newPassword);
    auth.destroyAllSessions(userId);
    res.json({ ok: true });
  }));

  return r;
}
