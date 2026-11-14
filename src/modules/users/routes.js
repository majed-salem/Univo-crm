import { Router } from 'express';
import { asyncRoute, badRequest, notFound } from '../../lib/errors.js';
import { parseBody } from '../../lib/validate.js';
import { tempPassword } from '../../lib/crypto.js';
import { emailLayout, escapeHtml } from '../../lib/mailer.js';
import { requirePerm } from '../../middleware/auth.js';
import { ROLES, PERMISSIONS, NOTIFICATION_TYPES, effectivePermissions } from '../../../public/js/shared/constants.js';

const ROLE_KEYS = ROLES.map((r) => r.key);

function cleanOverrides(obj = {}) {
  const out = {};
  for (const p of PERMISSIONS) if (typeof obj[p.key] === 'boolean') out[p.key] = obj[p.key];
  return out;
}

function toApi(row, { withEmail }) {
  const overrides = JSON.parse(row.permissions || '{}');
  return {
    id: row.id, name: row.name, role: row.role, active: !!row.active,
    ...(withEmail ? { email: row.email, permissions: overrides, perms: effectivePermissions(row.role, overrides), lastLoginAt: row.last_login_at, createdAt: row.created_at, mustChangePassword: !!row.must_change_password } : {}),
  };
}

export function userRoutes({ db, config, mailer, auth }) {
  const r = Router();
  const getRow = (id) => db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  const activeAdmins = () => db.prepare("SELECT COUNT(*) AS n FROM users WHERE role = 'admin' AND active = 1").get().n;

  function sendCredentials(row, password, { reset = false } = {}) {
    const url = config.appUrl;
    return mailer.send({
      to: row.email,
      subject: reset ? 'كلمة مرور مؤقتة جديدة لمنصة عملائي' : 'تمت إضافتك إلى منصة عملائي',
      text: `هلا ${row.name}\nرابط المنصة: ${url}\nالبريد: ${row.email}\nكلمة المرور المؤقتة: ${password}\nبيطلب منك تغييرها أول ما تدخل.`,
      html: emailLayout({
        title: reset ? 'كلمة مرور مؤقتة جديدة' : 'تمت إضافتك إلى منصة عملائي',
        body: `هلا ${escapeHtml(row.name)}،<br>البريد: <b dir="ltr">${escapeHtml(row.email)}</b><br>كلمة المرور المؤقتة: <b dir="ltr">${escapeHtml(password)}</b><br>بيطلب منك تغييرها أول ما تدخل.`,
        actionUrl: url, actionLabel: 'الدخول إلى المنصة',
      }),
    }).catch((e) => console.error('[mail] credentials failed:', e.message));
  }

  // Every signed-in user can read names (for "assigned to" pickers); details only for user managers.
  r.get('/', (req, res) => {
    const withEmail = req.user.perms.manageUsers;
    res.json(db.prepare('SELECT * FROM users ORDER BY created_at').all().map((u) => toApi(u, { withEmail })));
  });

  r.post('/', requirePerm('manageUsers'), asyncRoute(async (req, res) => {
    const body = parseBody(req.body, {
      name: { type: 'string', label: 'الاسم', required: true, max: 100 },
      email: { type: 'email', label: 'البريد الإلكتروني', required: true },
      role: { type: 'enum', label: 'الدور', values: ROLE_KEYS, required: true },
      permissions: { type: 'object', label: 'الصلاحيات' },
      sendEmail: { type: 'boolean' },
    });
    if (auth.findByEmail(body.email)) throw badRequest('هذا البريد مسجّل لموظف آخر');
    const password = tempPassword();
    const id = auth.createUser({ ...body, permissions: cleanOverrides(body.permissions), password, mustChange: true });
    const row = getRow(id);
    if (body.sendEmail) sendCredentials(row, password);
    res.status(201).json({ user: toApi(row, { withEmail: true }), tempPassword: password, emailed: !!body.sendEmail && mailer.enabled });
  }));

  r.patch('/:id', requirePerm('manageUsers'), asyncRoute(async (req, res) => {
    const row = getRow(req.params.id);
    if (!row) throw notFound('الموظف غير موجود');
    const body = parseBody(req.body, {
      name: { type: 'string', label: 'الاسم', required: true, max: 100 },
      email: { type: 'email', label: 'البريد الإلكتروني', required: true },
      role: { type: 'enum', label: 'الدور', values: ROLE_KEYS },
      permissions: { type: 'object', label: 'الصلاحيات' },
      active: { type: 'boolean' },
    }, { partial: true });
    const self = row.id === req.user.id;
    if (self && ((body.role && body.role !== row.role) || body.active === false)) throw badRequest('ما تقدر تغيّر دورك أو توقف حسابك بنفسك');
    const losingAdmin = row.role === 'admin' && row.active && ((body.role && body.role !== 'admin') || body.active === false);
    if (losingAdmin && activeAdmins() <= 1) throw badRequest('لازم يبقى مدير نظام واحد على الأقل');
    if (body.email && body.email !== row.email && auth.findByEmail(body.email)) throw badRequest('هذا البريد مسجّل لموظف آخر');

    const sets = [], vals = [];
    if (body.name !== undefined) { sets.push('name = ?'); vals.push(body.name); }
    if (body.email !== undefined) { sets.push('email = ?'); vals.push(body.email); }
    if (body.role !== undefined) { sets.push('role = ?'); vals.push(body.role); }
    if (body.permissions !== undefined) { sets.push('permissions = ?'); vals.push(JSON.stringify(cleanOverrides(body.permissions))); }
    if (body.active !== undefined) { sets.push('active = ?'); vals.push(body.active ? 1 : 0); }
    if (sets.length) db.prepare(`UPDATE users SET ${sets.join(', ')} WHERE id = ?`).run(...vals, row.id);
    if (body.active === false) auth.destroyAllSessions(row.id);
    res.json(toApi(getRow(row.id), { withEmail: true }));
  }));

  r.post('/:id/reset-password', requirePerm('manageUsers'), asyncRoute(async (req, res) => {
    const row = getRow(req.params.id);
    if (!row) throw notFound('الموظف غير موجود');
    const { sendEmail } = parseBody(req.body, { sendEmail: { type: 'boolean' } });
    const password = tempPassword();
    auth.setPassword(row.id, password, { mustChange: true });
    auth.destroyAllSessions(row.id);
    if (sendEmail) sendCredentials(row, password, { reset: true });
    res.json({ tempPassword: password, emailed: !!sendEmail && mailer.enabled });
  }));

  return r;
}

const isIso = (v) => typeof v === 'string' && v.length <= 40 && !Number.isNaN(new Date(v).getTime());

/** The signed-in user's own profile and notification preferences. */
export function meRoutes({ db }) {
  const r = Router();
  r.patch('/', asyncRoute(async (req, res) => {
    const body = parseBody(req.body, {
      name: { type: 'string', label: 'الاسم', required: true, max: 100 },
      notifyPrefs: { type: 'object', label: 'إعدادات الإشعارات' },
      uiPrefs: { type: 'object', label: 'التفضيلات' },
    }, { partial: true });
    if (body.uiPrefs !== undefined) {
      const list = Array.isArray(body.uiPrefs.savedRanges) ? body.uiPrefs.savedRanges.slice(0, 20) : [];
      const savedRanges = list.map((x) => ({
        id: String(x?.id || '').slice(0, 20),
        name: String(x?.name || '').trim().slice(0, 40),
        from: isIso(x?.from) ? x.from : null,
        to: isIso(x?.to) ? x.to : null,
      })).filter((x) => x.id && x.name && (x.from || x.to));
      db.prepare('UPDATE users SET ui_prefs = ? WHERE id = ?').run(JSON.stringify({ ...req.user.uiPrefs, savedRanges }), req.user.id);
    }
    if (body.name !== undefined) db.prepare('UPDATE users SET name = ? WHERE id = ?').run(body.name, req.user.id);
    if (body.notifyPrefs !== undefined) {
      const email = {};
      for (const t of NOTIFICATION_TYPES) {
        const v = body.notifyPrefs.email?.[t.key];
        email[t.key] = typeof v === 'boolean' ? v : !!req.user.notifyPrefs.email?.[t.key];
      }
      db.prepare('UPDATE users SET notify_prefs = ? WHERE id = ?').run(JSON.stringify({ email }), req.user.id);
    }
    res.json({ ok: true });
  }));
  return r;
}
