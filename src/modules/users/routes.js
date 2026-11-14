import { Router } from 'express';
import { asyncRoute, badRequest, notFound } from '../../lib/errors.js';
import { parseBody } from '../../lib/validate.js';
import { tempPassword, newId } from '../../lib/crypto.js';
import { emailLayout, escapeHtml } from '../../lib/mailer.js';
import { requirePerm } from '../../middleware/auth.js';
import { ROLES, PERMISSIONS, NOTIFICATION_TYPES, effectivePermissions } from '../../../public/js/shared/constants.js';

const ROLE_KEYS = ROLES.map((r) => r.key);
const FIELD_LABELS = { name: 'الاسم', email: 'البريد الإلكتروني', jobTitle: 'المسمى الوظيفي', other: 'أخرى' };

function cleanOverrides(obj = {}) {
  const out = {};
  for (const p of PERMISSIONS) if (typeof obj[p.key] === 'boolean') out[p.key] = obj[p.key];
  return out;
}

/** Public shape of an employee. Email, permissions and memberships only for user managers. */
export function userToApi(row, { withPrivate, workspaces } = {}) {
  const overrides = JSON.parse(row.permissions || '{}');
  return {
    id: row.id, name: row.name, role: row.role, active: !!row.active, jobTitle: row.job_title || '',
    avatarVersion: row.avatar_updated_at || null,
    ...(withPrivate ? {
      email: row.email, permissions: overrides, perms: effectivePermissions(row.role, overrides),
      lastLoginAt: row.last_login_at, createdAt: row.created_at, mustChangePassword: !!row.must_change_password,
      workspaceIds: workspaces ? workspaces.membershipsOf(row.id) : undefined,
    } : {}),
  };
}

export function userRoutes({ db, config, mailer, auth, notifier, workspaces }) {
  const r = Router();
  const getRow = (id) => db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  const activeAdmins = () => db.prepare("SELECT COUNT(*) AS n FROM users WHERE role = 'admin' AND active = 1").get().n;
  const full = (row) => userToApi(row, { withPrivate: true, workspaces });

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

  function validWorkspaceIds(ids) {
    if (!Array.isArray(ids)) return null;
    const known = new Set(db.prepare('SELECT id FROM workspaces').all().map((w) => w.id));
    return ids.filter((id) => known.has(id));
  }

  // Every signed-in user can read names, titles and photos; details only for user managers.
  r.get('/', (req, res) => {
    const withPrivate = req.user.perms.manageUsers;
    res.json(db.prepare('SELECT * FROM users ORDER BY created_at').all().map((u) => (withPrivate ? full(u) : userToApi(u))));
  });

  r.get('/:id/avatar', (req, res) => {
    const row = db.prepare('SELECT avatar FROM users WHERE id = ?').get(req.params.id);
    if (!row?.avatar) throw notFound('لا توجد صورة');
    res.set('Content-Type', 'image/jpeg');
    res.set('Cache-Control', 'private, max-age=86400');
    res.send(Buffer.from(row.avatar, 'base64'));
  });

  const userSchema = {
    name: { type: 'string', label: 'الاسم', required: true, max: 100 },
    email: { type: 'email', label: 'البريد الإلكتروني', required: true },
    role: { type: 'enum', label: 'الدور', values: ROLE_KEYS, required: true },
    jobTitle: { type: 'string', label: 'المسمى الوظيفي', max: 80 },
    permissions: { type: 'object', label: 'الصلاحيات' },
    workspaceIds: { type: 'list', label: 'المساحات' },
  };

  r.post('/', requirePerm('manageUsers'), asyncRoute(async (req, res) => {
    const body = parseBody(req.body, { ...userSchema, sendEmail: { type: 'boolean' } });
    if (auth.findByEmail(body.email)) throw badRequest('هذا البريد مسجّل لموظف آخر');
    const password = tempPassword();
    const id = auth.createUser({ ...body, permissions: cleanOverrides(body.permissions), password, mustChange: true });
    if (body.jobTitle) db.prepare('UPDATE users SET job_title = ? WHERE id = ?').run(body.jobTitle, id);
    workspaces.setMemberships(id, validWorkspaceIds(body.workspaceIds) || [req.user.workspaceId]);
    const row = getRow(id);
    if (body.sendEmail) sendCredentials(row, password);
    res.status(201).json({ user: full(row), tempPassword: password, emailed: !!body.sendEmail && mailer.enabled });
  }));

  r.patch('/:id', requirePerm('manageUsers'), asyncRoute(async (req, res) => {
    const row = getRow(req.params.id);
    if (!row) throw notFound('الموظف غير موجود');
    const body = parseBody(req.body, { ...userSchema, active: { type: 'boolean' } }, { partial: true });
    const self = row.id === req.user.id;
    if (self && ((body.role && body.role !== row.role) || body.active === false)) throw badRequest('ما تقدر تغيّر دورك أو توقف حسابك بنفسك');
    const losingAdmin = row.role === 'admin' && row.active && ((body.role && body.role !== 'admin') || body.active === false);
    if (losingAdmin && activeAdmins() <= 1) throw badRequest('لازم يبقى مدير نظام واحد على الأقل');
    if (body.email && body.email !== row.email && auth.findByEmail(body.email)) throw badRequest('هذا البريد مسجّل لموظف آخر');

    const cols = { name: 'name', email: 'email', role: 'role', jobTitle: 'job_title' };
    const sets = [], vals = [];
    for (const [k, col] of Object.entries(cols)) if (body[k] !== undefined) { sets.push(`${col} = ?`); vals.push(body[k]); }
    if (body.permissions !== undefined) { sets.push('permissions = ?'); vals.push(JSON.stringify(cleanOverrides(body.permissions))); }
    if (body.active !== undefined) { sets.push('active = ?'); vals.push(body.active ? 1 : 0); }
    if (sets.length) db.prepare(`UPDATE users SET ${sets.join(', ')} WHERE id = ?`).run(...vals, row.id);
    const ws = validWorkspaceIds(body.workspaceIds);
    if (ws) workspaces.setMemberships(row.id, ws);
    if (body.active === false) auth.destroyAllSessions(row.id);
    res.json(full(getRow(row.id)));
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

  // ---- requests from employees to change their name, email or job title ----
  const reqToApi = (x) => ({ id: x.id, userId: x.user_id, userName: x.user_name, field: x.field, fieldLabel: FIELD_LABELS[x.field], value: x.value, note: x.note, status: x.status, createdAt: x.created_at, current: x.field === 'jobTitle' ? x.job_title : x[x.field] });

  r.get('/change-requests/pending', requirePerm('manageUsers'), (req, res) => {
    res.json(db.prepare(`SELECT c.*, u.name AS user_name, u.name, u.email, u.job_title FROM change_requests c JOIN users u ON u.id = c.user_id
      WHERE c.status = 'pending' ORDER BY c.created_at`).all().map(reqToApi));
  });

  r.post('/change-requests/:id/:decision', requirePerm('manageUsers'), asyncRoute(async (req, res) => {
    const { decision } = req.params;
    if (!['approve', 'reject'].includes(decision)) throw notFound();
    const cr = db.prepare("SELECT * FROM change_requests WHERE id = ? AND status = 'pending'").get(req.params.id);
    if (!cr) throw notFound('الطلب غير موجود أو تم الرد عليه');
    if (decision === 'approve') {
      if (cr.field === 'email') {
        const email = parseBody({ email: cr.value }, { email: userSchema.email }).email;
        const other = auth.findByEmail(email);
        if (other && other.id !== cr.user_id) throw badRequest('هذا البريد مسجّل لموظف آخر');
        db.prepare('UPDATE users SET email = ? WHERE id = ?').run(email, cr.user_id);
      } else if (cr.field === 'name' && cr.value) {
        db.prepare('UPDATE users SET name = ? WHERE id = ?').run(cr.value.slice(0, 100), cr.user_id);
      } else if (cr.field === 'jobTitle') {
        db.prepare('UPDATE users SET job_title = ? WHERE id = ?').run((cr.value || '').slice(0, 80), cr.user_id);
      }
    }
    db.prepare('UPDATE change_requests SET status = ?, decided_by = ?, decided_at = ? WHERE id = ?')
      .run(decision === 'approve' ? 'approved' : 'rejected', req.user.id, new Date().toISOString(), cr.id);
    notifier.notify({
      userId: cr.user_id, actorId: req.user.id, type: 'request_decided',
      title: decision === 'approve' ? `تمت الموافقة على تعديل ${FIELD_LABELS[cr.field]}` : `تم رفض طلب تعديل ${FIELD_LABELS[cr.field]}`,
      body: `${cr.value ? `القيمة المطلوبة: ${cr.value}\n` : ''}بواسطة: ${req.user.name}`,
      link: '#profile',
    });
    res.json({ ok: true });
  }));

  return r;
}

const isIso = (v) => typeof v === 'string' && v.length <= 40 && !Number.isNaN(new Date(v).getTime());
const AVATAR_RE = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/;

/**
 * The signed-in user's own settings. Name, email and job title are NOT editable here:
 * the employee sends a change request and a user manager approves it.
 */
export function meRoutes({ db, notifier }) {
  const r = Router();

  r.patch('/', asyncRoute(async (req, res) => {
    const body = parseBody(req.body, {
      notifyPrefs: { type: 'object', label: 'إعدادات الإشعارات' },
      uiPrefs: { type: 'object', label: 'التفضيلات' },
    }, { partial: true });
    if (body.notifyPrefs !== undefined) {
      const email = {};
      for (const t of NOTIFICATION_TYPES) {
        const v = body.notifyPrefs.email?.[t.key];
        email[t.key] = typeof v === 'boolean' ? v : !!req.user.notifyPrefs.email?.[t.key];
      }
      db.prepare('UPDATE users SET notify_prefs = ? WHERE id = ?').run(JSON.stringify({ email }), req.user.id);
    }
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
    res.json({ ok: true });
  }));

  /** Body: { image: "data:image/jpeg;base64,..." } (the browser resizes to 256px first), or { image: null } to remove. */
  r.put('/avatar', asyncRoute(async (req, res) => {
    const image = req.body?.image;
    if (image === null) {
      db.prepare('UPDATE users SET avatar = NULL, avatar_updated_at = NULL WHERE id = ?').run(req.user.id);
      return res.json({ avatarVersion: null });
    }
    const m = typeof image === 'string' && image.match(AVATAR_RE);
    if (!m) throw badRequest('الصورة لازم تكون بصيغة JPEG');
    const bytes = Buffer.from(m[1], 'base64');
    if (bytes.length > 150 * 1024) throw badRequest('الصورة كبيرة، اختر صورة أصغر');
    if (bytes[0] !== 0xff || bytes[1] !== 0xd8) throw badRequest('ملف الصورة غير صالح');
    const version = new Date().toISOString();
    db.prepare('UPDATE users SET avatar = ?, avatar_updated_at = ? WHERE id = ?').run(m[1], version, req.user.id);
    res.json({ avatarVersion: version });
  }));

  r.get('/change-requests', (req, res) => {
    res.json(db.prepare('SELECT id, field, value, note, status, created_at AS createdAt FROM change_requests WHERE user_id = ? ORDER BY created_at DESC LIMIT 20').all(req.user.id));
  });

  r.post('/change-requests', asyncRoute(async (req, res) => {
    const body = parseBody(req.body, {
      field: { type: 'enum', label: 'الحقل', values: Object.keys(FIELD_LABELS), required: true },
      value: { type: 'string', label: 'القيمة الجديدة', max: 200 },
      note: { type: 'text', label: 'ملاحظة', max: 500 },
    });
    if (body.field !== 'other' && !body.value) throw badRequest('اكتب القيمة الجديدة');
    if (db.prepare("SELECT COUNT(*) AS n FROM change_requests WHERE user_id = ? AND status = 'pending'").get(req.user.id).n >= 5) {
      throw badRequest('عندك طلبات كثيرة بانتظار الرد');
    }
    const id = newId();
    db.prepare('INSERT INTO change_requests (id, user_id, field, value, note, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(id, req.user.id, body.field, body.value || '', body.note || '', new Date().toISOString());
    notifier.notifyWhere('manageUsers', {
      actorId: req.user.id, type: 'change_request',
      title: `${req.user.name} يطلب تعديل ${FIELD_LABELS[body.field]}`,
      body: [body.value && `القيمة المطلوبة: ${body.value}`, body.note && `ملاحظة: ${body.note}`].filter(Boolean).join('\n'),
      link: '#settings/team',
    });
    res.status(201).json({ id });
  }));

  return r;
}
