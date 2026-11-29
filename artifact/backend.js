// In-page backend for the claude.ai page build.
// Answers the same API the hosted server does (see src/modules), using the page's shared database
// (`db` capability) and the viewer's Claude identity (`user` capability) instead of a server.
//
// Limits compared with the hosted server, by nature of a claude.ai page:
//  - sign-in is the viewer's Claude account (no email + password); people get access via the page's Share menu
//  - no email sending (in-app notifications only)
//  - permissions are applied by this code in each viewer's browser; the database rules additionally
//    reserve team, workspace and profile writes for page editors (see artifact/manifest.json)
import { setTransport, ApiError, workspaceId } from '../public/js/lib/api.js';
import { effectivePermissions, defaultNotifyPrefs, PERMISSIONS, ROLES, DEAL_STAGES, LEAD_STATUSES, CLOSED_STAGES, ACTIVITY_KINDS, stageName } from '../public/js/shared/constants.js';

const COLLECTIONS = ['workspaces', 'team', 'profiles', 'contacts', 'deals', 'activities', 'templates', 'reportDefs', 'notifications', 'changeRequests'];
const DEFAULT_WS = { id: 'ws-default', name: 'مساحة العمل الرئيسية', settings: {} };
const DEFAULT_TEMPLATES = [
  { name: 'ترحيب بعميل جديد', body: 'هلا {الاسم}، معك {الموظف} من فريق المبيعات. شكراً لتواصلك معنا، كيف أقدر أخدمك؟' },
  { name: 'متابعة عرض السعر', body: 'مساء الخير {الاسم}، حبيت أتابع معك بخصوص عرض السعر ({الصفقة}) بقيمة {المبلغ}. هل عندك أي استفسار؟' },
  { name: 'تذكير بموعد', body: 'أهلاً {الاسم}، نذكّرك بموعدنا القادم. إذا تحتاج تغيير الموعد بلغنا هنا.' },
];
const FIELD_LABELS = { name: 'الاسم', email: 'البريد الإلكتروني', jobTitle: 'المسمى الوظيفي', other: 'أخرى' };
const SIGNED_OUT_KEY = 'amali-signed-out';

const S = Object.fromEntries(COLLECTIONS.map((c) => [c, new Map()]));
let db = null, U = null, viewer = null, canWrite = true, prefs = {}, ready = null, profiles = {};

// ---------- helpers ----------
const now = () => new Date().toISOString();
const newId = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`);
const fail = (status, message, code) => { throw Object.assign(new Error(message), { status, code }); };
const list = (c) => [...S[c].values()];
const clean = (o) => JSON.parse(JSON.stringify(o));

async function put(col, obj) {
  const { id, ...rest } = obj;
  S[col].set(id, { id, ...rest });
  try { await db.doc(`${col}/${id}`).set(clean(rest)); } catch (e) { S[col].delete(id); throw writeError(e); }
  return S[col].get(id);
}
async function patchDoc(col, id, changes) {
  const cur = S[col].get(id);
  return put(col, { ...cur, ...changes, updatedAt: now() });
}
async function remove(col, id) {
  const prev = S[col].get(id);
  S[col].delete(id);
  try { await db.doc(`${col}/${id}`).delete(); } catch (e) { if (prev) S[col].set(id, prev); throw writeError(e); }
}
function writeError(e) {
  if (e?.code === 'invalid_argument') return Object.assign(new Error('ما عندك صلاحية تعديل في الصفحة. اطلب من المالك صلاحية Contributor أو Editor.'), { status: 403 });
  if (e?.code === 'quota_exceeded') return Object.assign(new Error('امتلأت مساحة البيانات. احذف سجلات قديمة ثم حاول مرة ثانية.'), { status: 507 });
  return Object.assign(new Error('تعذّر الحفظ، تحقق من الاتصال وحاول مرة ثانية'), { status: 503 });
}
async function savePrefs(changes) {
  prefs = { ...prefs, ...changes };
  await db.doc(`data/users/${viewer.id}/prefs`).set(clean(prefs));
}

// ---------- startup: subscribe to every collection, bootstrap the owner ----------
function subscribe(col) {
  return new Promise((resolve) => {
    let first = true;
    const done = () => { if (first) { first = false; resolve(); } };
    const timer = setTimeout(done, 10000);
    db.collection(col).onSnapshot((snap) => {
      const map = new Map();
      snap.docs.forEach((d) => map.set(d.id, { id: d.id, ...d.data() }));
      S[col] = map;
      if (first && !snap.metadata.fromCache) { clearTimeout(timer); done(); return; }
      if (!first) window.dispatchEvent(new Event('amali-data-changed'));
    }, () => { clearTimeout(timer); done(); });
  });
}

async function init() {
  const c = window.claude;
  if (!c?.use) fail(503, 'افتح الرابط من claude.ai عشان تشتغل المنصة');
  [db, U] = await Promise.all([c.use('db'), c.use('user')]);
  if (!db) fail(503, 'سجّل دخولك في Claude ثم افتح الرابط مرة ثانية');
  viewer = U ? await U.me() : null;
  if (U) { const w = await U.can('data.write'); if (w === false) canWrite = false; }
  await Promise.all(COLLECTIONS.map(subscribe));
  if (viewer?.id) {
    try { const p = await db.doc(`data/users/${viewer.id}/prefs`).get(); prefs = p.exists ? { ...p.data() } : {}; } catch { prefs = {}; }
  }
  // The page owner is the first administrator; also create the first workspace and its templates.
  if (viewer?.isOwner && viewer.id && canWrite) {
    if (!S.team.has(viewer.id)) await put('team', { id: viewer.id, role: 'admin', permissions: {}, isOwner: true, active: true, workspaceIds: [DEFAULT_WS.id], createdAt: now() });
    if (!S.workspaces.size) {
      await put('workspaces', { ...DEFAULT_WS, createdAt: now() });
      if (!list('templates').length) for (const t of DEFAULT_TEMPLATES) await put('templates', { id: newId(), ...t, workspaceId: DEFAULT_WS.id, createdAt: now() });
    }
  }
}

// ---------- identity, permissions, workspaces ----------
async function resolveProfiles(ids) {
  const missing = ids.filter((id) => id && !(id in profiles));
  if (missing.length && U) Object.assign(profiles, await U.profiles(missing));
}
const displayName = (id) => S.team.get(id)?.displayName || profiles[id]?.name || (id === viewer?.id && viewer.name) || 'موظف';

function currentUser() {
  if (!viewer?.id) return null;
  const t = S.team.get(viewer.id);
  const role = viewer.isOwner ? 'admin' : t && t.active !== false ? t.role : null;
  if (!role) return null;
  const overrides = viewer.isOwner ? {} : t?.permissions || {};
  const perms = effectivePermissions(role, overrides);
  if (!canWrite) for (const k of Object.keys(perms)) if (!['viewAll', 'reports'].includes(k)) perms[k] = false;
  const ws = accessibleWorkspaces(role, t);
  const chosen = ws.find((w) => w.id === workspaceId()) || ws[0];
  return {
    id: viewer.id, name: displayName(viewer.id), email: viewer.email || profiles[viewer.id]?.email || '', role,
    permissionOverrides: overrides, perms, jobTitle: t?.jobTitle || '',
    avatarUrl: S.profiles.get(viewer.id)?.avatar || '',
    notifyPrefs: prefs.notifyPrefs || defaultNotifyPrefs(), uiPrefs: prefs.uiPrefs || {},
    mustChangePassword: false, workspaceId: chosen?.id, workspaces: ws, ws: chosen,
  };
}
function accessibleWorkspaces(role, t) {
  const all = list('workspaces').sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
  const rows = all.length ? all : [DEFAULT_WS];
  const mine = role === 'admin' ? rows : rows.filter((w) => (t?.workspaceIds || [DEFAULT_WS.id]).includes(w.id));
  return mine.map((w) => ({ id: w.id, name: w.name, settings: w.settings || {} }));
}
const wsOf = (x) => x.workspaceId || DEFAULT_WS.id;
function isMember(userId, wsId) {
  const t = S.team.get(userId);
  if (!t || t.active === false) return false;
  return t.role === 'admin' || t.isOwner || (t.workspaceIds || [DEFAULT_WS.id]).includes(wsId);
}
const memberIds = (wsId) => list('team').filter((t) => isMember(t.id, wsId)).map((t) => t.id);
function need(me, perm) { if (!me.perms[perm]) fail(403, 'ما عندك صلاحية لهذا الإجراء'); }
function resolveOwner(me, requested, current) {
  if (requested === undefined) return current === undefined ? me.id : current;
  if (!me.perms.assign) return requested === me.id || requested === current ? requested : me.id;
  if (requested === null || requested === '') return null;
  return isMember(requested, me.workspaceId) ? requested : me.id;
}

// ---------- record visibility (same rules as src/services/access.js) ----------
function visible(me) {
  const ws = me.workspaceId;
  const contacts = list('contacts').filter((c) => wsOf(c) === ws).map(legacyContact);
  const deals = list('deals').filter((d) => wsOf(d) === ws);
  const acts = list('activities').filter((a) => wsOf(a) === ws).map(legacyActivity);
  if (me.perms.viewAll) return { contacts, deals, activities: acts };
  const mine = me.id;
  const myDeals = new Set(deals.filter((d) => d.ownerId === mine).map((d) => d.contactId));
  const vc = contacts.filter((c) => c.ownerId === mine || myDeals.has(c.id));
  const cIds = new Set(vc.map((c) => c.id));
  const vd = deals.filter((d) => d.ownerId === mine || cIds.has(d.contactId));
  const dIds = new Set(vd.map((d) => d.id));
  const va = acts.filter((a) => a.byId === mine || a.ownerId === mine || cIds.has(a.contactId) || dIds.has(a.dealId));
  return { contacts: vc, deals: vd, activities: va };
}
// Records saved by the first version of this page used slightly different fields.
function legacyContact(c) { return { workspaceId: DEFAULT_WS.id, ...c }; }
function legacyActivity(a) {
  if (a.dueAt || !a.due) return a;
  return { ...a, dueAt: new Date(`${a.due}T09:00`).toISOString() };
}
const byDate = (a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
function load(me, col, id, label) {
  const v = visible(me)[col].find((x) => x.id === id);
  if (!v) fail(404, `${label} غير موجود`);
  return v;
}

// ---------- notifications ----------
async function notify({ userId, actorId, workspaceId: ws = null, type, title, body = '', link = '' }) {
  if (!userId || userId === actorId) return;
  const t = S.team.get(userId);
  if (!t || t.active === false) return;
  await put('notifications', { id: newId(), userId, type, title, body, link, workspaceId: ws, read: false, createdAt: now() });
}
async function notifyWhere(perm, payload, filter = () => true) {
  for (const t of list('team')) {
    if (t.active === false) continue;
    const perms = effectivePermissions(t.isOwner ? 'admin' : t.role, t.isOwner ? {} : t.permissions || {});
    if (perms[perm] && filter(t.id)) await notify({ ...payload, userId: t.id });
  }
}
const money = (n) => `${Math.round(+n || 0).toLocaleString('en-US')} ر.س`;

// ---------- validation ----------
function str(v, label, { required = false, max = 200 } = {}) {
  const s = v === null || v === undefined ? '' : String(v).trim();
  if (required && !s) fail(400, `الحقل "${label}" مطلوب`);
  if (s.length > max) fail(400, `"${label}" أطول من المسموح`);
  return s;
}
function num(v, label, { min = 0, max = Infinity, nullable = false } = {}) {
  if ((v === null || v === '' || v === undefined) && nullable) return null;
  const n = Number(v ?? 0);
  if (!Number.isFinite(n) || n < min || n > max) fail(400, `"${label}" غير صحيح`);
  return n;
}
function iso(v, label) {
  const d = new Date(v);
  if (!v || Number.isNaN(d.getTime())) fail(400, `حدد ${label}`);
  return d.toISOString();
}
const CONTACT_FIELDS = { name: 'الاسم', company: 'الشركة', phone: 'الجوال', email: 'البريد', city: 'المدينة', source: 'المصدر', notes: 'ملاحظات' };
function pickContact(body, partial) {
  const out = {};
  for (const [k, label] of Object.entries(CONTACT_FIELDS)) if (!partial || k in body) out[k] = str(body[k], label, { required: k === 'name', max: k === 'notes' ? 5000 : 200 });
  if ('status' in body) { if (![...LEAD_STATUSES.map((s) => s.key), 'converted'].includes(body.status)) fail(400, 'حالة غير مقبولة'); out.status = body.status; }
  if (partial && 'createdAt' in body) out.createdAt = iso(body.createdAt, 'تاريخ الإضافة');
  return out;
}
function pickDeal(body, partial) {
  const out = {};
  if (!partial || 'title' in body) out.title = str(body.title, 'اسم الصفقة', { required: true });
  if (!partial || 'contactId' in body) out.contactId = str(body.contactId, 'العميل', { required: true });
  if (!partial || 'amount' in body) out.amount = num(body.amount, 'القيمة');
  if ('probability' in body) out.probability = num(body.probability, 'الاحتمالية', { max: 100, nullable: true });
  if ('stage' in body) { if (!DEAL_STAGES.some((s) => s.key === body.stage)) fail(400, 'مرحلة غير مقبولة'); out.stage = body.stage; }
  if ('closeDate' in body) out.closeDate = body.closeDate ? str(body.closeDate, 'تاريخ الإغلاق', { max: 10 }) : null;
  if ('lossReason' in body) out.lossReason = str(body.lossReason, 'سبب الخسارة', { max: 100 });
  if ('notes' in body) out.notes = str(body.notes, 'ملاحظات', { max: 5000 });
  if (partial && 'createdAt' in body) out.createdAt = iso(body.createdAt, 'تاريخ الإنشاء');
  if (partial && 'closedAt' in body && body.closedAt) out.closedAt = iso(body.closedAt, 'تاريخ الإغلاق');
  return out;
}

// ---------- user shape ----------
function userToApi(t, withPrivate) {
  const base = { id: t.id, name: displayName(t.id), role: t.isOwner ? 'admin' : t.role, active: t.active !== false, jobTitle: t.jobTitle || '', avatarUrl: S.profiles.get(t.id)?.avatar || '' };
  if (!withPrivate) return base;
  const overrides = t.permissions || {};
  return { ...base, email: profiles[t.id]?.email || '', permissions: overrides, perms: effectivePermissions(base.role, overrides), lastLoginAt: t.lastSeenAt || null, createdAt: t.createdAt, mustChangePassword: false, workspaceIds: t.workspaceIds || [DEFAULT_WS.id] };
}

// ---------- routes ----------
const routes = [];
const route = (method, pattern, fn) => routes.push({ method, re: new RegExp(`^${pattern.replace(/:(\w+)/g, '(?<$1>[^/]+)')}$`), fn });

route('GET', '/auth/me', async () => {
  if (sessionStorage.getItem(SIGNED_OUT_KEY) === '1') return { user: null, reason: 'signed_out' };
  if (!viewer?.id) return { user: null, reason: 'no_identity' };
  await resolveProfiles([viewer.id]);
  const me = currentUser();
  return me ? { user: me } : { user: null, reason: 'not_member' };
});
route('POST', '/auth/change-password', async (me, body) => {
  const accounts = window.claude?.accounts;
  if (!accounts || !viewer?.id) fail(404, 'غير متاح');
  await accounts.changePassword(viewer.id, String(body.currentPassword || ''), String(body.newPassword || ''));
  return { ok: true };
});
route('POST', '/auth/login', async () => { sessionStorage.removeItem(SIGNED_OUT_KEY); return { ok: true }; });
route('POST', '/auth/logout', async () => { sessionStorage.setItem(SIGNED_OUT_KEY, '1'); return { ok: true }; });

route('GET', '/data', async (me) => {
  await resolveProfiles(list('team').map((t) => t.id));
  const v = visible(me);
  const ws = me.workspaceId;
  return {
    me: { ...me, ws: undefined, workspaces: undefined },
    workspace: me.ws, workspaces: me.workspaces.map((w) => ({ id: w.id, name: w.name })), members: memberIds(ws),
    contacts: v.contacts.sort(byDate), deals: v.deals.sort(byDate), activities: v.activities.sort(byDate),
    users: list('team').map((t) => userToApi(t, false)),
    templates: list('templates').filter((t) => wsOf(t) === ws && !t.deleted).sort((a, b) => a.name.localeCompare(b.name, 'ar')),
    reportDefs: list('reportDefs').filter((r) => wsOf(r) === ws),
    favorites: prefs.favorites || [],
    unread: list('notifications').filter((n) => n.userId === me.id && !n.read).length,
  };
});

route('GET', '/notifications', async (me) => {
  const mine = list('notifications').filter((n) => n.userId === me.id).sort(byDate);
  return { items: mine.slice(0, 50).map((n) => ({ ...n, read: !!n.read })), unread: mine.filter((n) => !n.read).length };
});
route('POST', '/notifications/read', async (me, body) => {
  const mine = list('notifications').filter((n) => n.userId === me.id && !n.read);
  const ids = body?.all ? mine.map((n) => n.id) : (body?.ids || []);
  for (const n of mine) if (ids.includes(n.id)) await patchDoc('notifications', n.id, { read: true });
  return { ok: true };
});

// contacts
const announceContact = (c, me) => notify({ userId: c.ownerId, actorId: me.id, workspaceId: c.workspaceId, type: 'lead_assigned', title: `تم إسناد ${c.type === 'customer' ? 'عميل' : 'ليد'} لك: ${c.name}`, body: [c.company, c.phone, c.source && `المصدر: ${c.source}`, `بواسطة: ${me.name}`].filter(Boolean).join('\n'), link: `#contact/${c.id}` });
route('POST', '/contacts', async (me, body) => {
  need(me, 'edit');
  const c = await put('contacts', { id: newId(), status: 'new', ...pickContact(body, false), type: 'lead', ownerId: resolveOwner(me, body.ownerId), createdBy: me.id, workspaceId: me.workspaceId, createdAt: now(), updatedAt: now() });
  await announceContact(c, me);
  return c;
});
route('PATCH', '/contacts/:id', async (me, body, p) => {
  need(me, 'edit');
  const cur = load(me, 'contacts', p.id, 'العميل');
  const ch = pickContact(body, true);
  if ('ownerId' in body) ch.ownerId = resolveOwner(me, body.ownerId, cur.ownerId);
  if (ch.status === 'converted' && cur.type !== 'customer') Object.assign(ch, { type: 'customer', convertedAt: now() });
  const c = await patchDoc('contacts', cur.id, ch);
  if ('ownerId' in ch && ch.ownerId !== cur.ownerId) await announceContact(c, me);
  return c;
});
route('POST', '/contacts/:id/convert', async (me, body, p) => {
  need(me, 'edit');
  const cur = load(me, 'contacts', p.id, 'العميل');
  return cur.type === 'customer' ? cur : patchDoc('contacts', cur.id, { type: 'customer', status: 'converted', convertedAt: now() });
});
route('DELETE', '/contacts/:id', async (me, body, p) => {
  need(me, 'delete');
  const cur = load(me, 'contacts', p.id, 'العميل');
  for (const d of list('deals').filter((x) => x.contactId === cur.id)) {
    for (const a of list('activities').filter((x) => x.dealId === d.id)) await remove('activities', a.id);
    await remove('deals', d.id);
  }
  for (const a of list('activities').filter((x) => x.contactId === cur.id)) await remove('activities', a.id);
  await remove('contacts', cur.id);
  return { ok: true };
});

// deals
async function onStage(deal, prev, me) {
  if (deal.stage === prev) return deal;
  const closing = CLOSED_STAGES.includes(deal.stage);
  deal = await patchDoc('deals', deal.id, { closedAt: closing ? now() : null });
  if (deal.stage === 'won') {
    const c = S.contacts.get(deal.contactId);
    if (c && c.type !== 'customer') await patchDoc('contacts', c.id, { type: 'customer', status: 'converted', convertedAt: now() });
  }
  if (closing) {
    const payload = { actorId: me.id, workspaceId: wsOf(deal), type: 'deal_closed', title: `صفقة ${stageName(me.ws.settings, deal.stage)}: ${deal.title}`, body: `القيمة: ${money(deal.amount)}\nبواسطة: ${me.name}`, link: `#deal/${deal.id}` };
    await notifyWhere('viewAll', payload, (uid) => isMember(uid, wsOf(deal)) && uid !== deal.ownerId);
    if (deal.ownerId) await notify({ ...payload, userId: deal.ownerId });
  }
  return deal;
}
const announceDeal = (d, me) => notify({ userId: d.ownerId, actorId: me.id, workspaceId: wsOf(d), type: 'deal_assigned', title: `تم إسناد صفقة لك: ${d.title}`, body: `القيمة: ${money(d.amount)}\nالمرحلة: ${stageName(me.ws.settings, d.stage)}\nبواسطة: ${me.name}`, link: `#deal/${d.id}` });
route('POST', '/deals', async (me, body) => {
  need(me, 'edit');
  const fields = pickDeal(body, false);
  load(me, 'contacts', fields.contactId, 'العميل');
  let d = await put('deals', { id: newId(), stage: 'qualification', ...fields, ownerId: resolveOwner(me, body.ownerId), createdBy: me.id, workspaceId: me.workspaceId, createdAt: now(), updatedAt: now() });
  await announceDeal(d, me);
  d = await onStage(d, 'qualification', me);
  return d;
});
route('PATCH', '/deals/:id', async (me, body, p) => {
  need(me, 'edit');
  const cur = load(me, 'deals', p.id, 'الصفقة');
  const ch = pickDeal(body, true);
  if (ch.contactId) load(me, 'contacts', ch.contactId, 'العميل');
  if ('ownerId' in body) ch.ownerId = resolveOwner(me, body.ownerId, cur.ownerId);
  let d = await patchDoc('deals', cur.id, ch);
  if ('ownerId' in ch && ch.ownerId !== cur.ownerId) await announceDeal(d, me);
  d = await onStage(d, cur.stage, me);
  return d;
});
route('DELETE', '/deals/:id', async (me, body, p) => {
  need(me, 'delete');
  const cur = load(me, 'deals', p.id, 'الصفقة');
  for (const a of list('activities').filter((x) => x.dealId === cur.id)) await remove('activities', a.id);
  await remove('deals', cur.id);
  return { ok: true };
});

// activities and tasks
const fmtWhen = (v) => new Date(v).toLocaleString('ar-SA-u-ca-gregory-nu-latn', { dateStyle: 'medium', timeStyle: 'short' });
const announceTask = (a, me) => a.kind === 'task' && notify({ userId: a.ownerId, actorId: me.id, workspaceId: wsOf(a), type: 'task_assigned', title: `مهمة جديدة لك: ${a.text}`, body: `الموعد: ${fmtWhen(a.dueAt)}\nبواسطة: ${me.name}`, link: a.contactId ? `#contact/${a.contactId}` : '#tasks' });
route('POST', '/activities', async (me, body) => {
  need(me, 'edit');
  if (!ACTIVITY_KINDS.some((k) => k.key === body.kind)) fail(400, 'نوع غير مقبول');
  const a = { id: newId(), kind: body.kind, text: str(body.text, 'النص', { required: true, max: 3000 }), contactId: body.contactId || null, dealId: body.dealId || null };
  if (a.dealId) { const d = load(me, 'deals', a.dealId, 'الصفقة'); a.contactId ||= d.contactId; }
  if (a.contactId) load(me, 'contacts', a.contactId, 'العميل');
  if (a.kind === 'task') { a.dueAt = iso(body.dueAt, 'تاريخ ووقت المهمة'); a.done = false; } else { a.dueAt = null; a.done = false; }
  Object.assign(a, { ownerId: resolveOwner(me, body.ownerId), byId: me.id, workspaceId: me.workspaceId, createdAt: now() });
  const saved = await put('activities', a);
  if (['call', 'whatsapp', 'meeting', 'email'].includes(a.kind) && a.contactId) {
    const c = S.contacts.get(a.contactId);
    if (c && c.type !== 'customer' && (c.status || 'new') === 'new') await patchDoc('contacts', c.id, { status: 'contacted' });
  }
  await announceTask(saved, me);
  return saved;
});
route('PATCH', '/activities/:id', async (me, body, p) => {
  need(me, 'edit');
  const cur = load(me, 'activities', p.id, 'النشاط');
  const ch = {};
  if ('text' in body) ch.text = str(body.text, 'النص', { required: true, max: 3000 });
  if ('dueAt' in body) { ch.dueAt = iso(body.dueAt, 'تاريخ ووقت المهمة'); ch.due = null; }
  if ('done' in body) { ch.done = !!body.done; ch.doneAt = body.done ? now() : null; }
  if ('ownerId' in body) ch.ownerId = resolveOwner(me, body.ownerId, cur.ownerId);
  const a = await patchDoc('activities', cur.id, ch);
  if ('ownerId' in ch && ch.ownerId !== cur.ownerId) await announceTask(legacyActivity(a), me);
  return legacyActivity(a);
});
route('DELETE', '/activities/:id', async (me, body, p) => {
  const cur = load(me, 'activities', p.id, 'النشاط');
  if (cur.byId !== me.id && !me.perms.delete) fail(403, 'ما عندك صلاحية الحذف');
  await remove('activities', cur.id);
  return { ok: true };
});

// employees
route('GET', '/users', async (me) => {
  await resolveProfiles(list('team').map((t) => t.id));
  return list('team').sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt))).map((t) => userToApi(t, me.perms.manageUsers));
});
function cleanOverrides(obj = {}) {
  const out = {};
  for (const p of PERMISSIONS) if (typeof obj[p.key] === 'boolean') out[p.key] = obj[p.key];
  return out;
}
const knownWs = (ids) => (Array.isArray(ids) ? ids.filter((id) => list('workspaces').some((w) => w.id === id) || id === DEFAULT_WS.id) : null);
route('POST', '/users', async (me, body) => {
  need(me, 'manageUsers');
  const email = str(body.email, 'البريد الإلكتروني', { required: true }).toLowerCase();
  if (!ROLES.some((r) => r.key === body.role)) fail(400, 'اختر الدور');
  // Builds with their own accounts (the GitHub Pages version) create a sign-in with a temporary password.
  const accounts = window.claude?.accounts;
  let tempPassword = null;
  let hit;
  if (accounts) {
    const acc = await accounts.create({ email, name: str(body.name, 'الاسم', { required: true, max: 100 }) });
    hit = { id: acc.id, name: body.name, email };
    tempPassword = acc.tempPassword;
  } else {
    const hits = U ? await U.search(email) : [];
    hit = hits.find((h) => (h.email || '').toLowerCase() === email) || (hits.length === 1 ? hits[0] : null);
    if (!hit) fail(400, 'ما لقينا هذا البريد في منظمتك. تأكد من البريد، وإن الموظف عنده حساب Claude في نفس المنظمة');
  }
  if (S.team.has(hit.id)) fail(400, 'هذا الموظف مضاف مسبقاً');
  profiles[hit.id] = hit;
  const t = await put('team', { id: hit.id, role: body.role, permissions: cleanOverrides(body.permissions), displayName: str(body.name, 'الاسم', { max: 100 }) || '', jobTitle: str(body.jobTitle, 'المسمى الوظيفي', { max: 80 }), active: true, workspaceIds: knownWs(body.workspaceIds) || [me.workspaceId], createdAt: now() });
  return { user: userToApi(t, true), tempPassword, emailed: false };
});
route('POST', '/users/:id/reset-password', async (me, body, p) => {
  need(me, 'manageUsers');
  if (!window.claude?.accounts) fail(404, 'غير متاح');
  return { tempPassword: await window.claude.accounts.reset(p.id), emailed: false };
});
route('PATCH', '/users/:id', async (me, body, p) => {
  need(me, 'manageUsers');
  const t = S.team.get(p.id);
  if (!t) fail(404, 'الموظف غير موجود');
  const self = t.id === me.id;
  if (self && ((body.role && body.role !== t.role) || body.active === false)) fail(400, 'ما تقدر تغيّر دورك أو توقف حسابك بنفسك');
  if (t.isOwner && (body.active === false || (body.role && body.role !== 'admin'))) fail(400, 'مالك الصفحة يبقى مدير النظام');
  if (body.email && body.email.toLowerCase() !== (profiles[t.id]?.email || '').toLowerCase()) fail(400, 'البريد مرتبط بحساب Claude للموظف ولا يتغير من هنا');
  const ch = {};
  if ('name' in body) ch.displayName = str(body.name, 'الاسم', { required: true, max: 100 });
  if ('jobTitle' in body) ch.jobTitle = str(body.jobTitle, 'المسمى الوظيفي', { max: 80 });
  if (body.role && !self) { if (!ROLES.some((r) => r.key === body.role)) fail(400, 'دور غير مقبول'); ch.role = body.role; }
  if ('permissions' in body) ch.permissions = cleanOverrides(body.permissions);
  if ('active' in body) ch.active = !!body.active;
  const ws = knownWs(body.workspaceIds);
  if (ws) ch.workspaceIds = ws;
  return userToApi(await patchDoc('team', t.id, ch), true);
});
route('GET', '/users/change-requests/pending', async (me) => {
  need(me, 'manageUsers');
  await resolveProfiles(list('changeRequests').map((r) => r.userId));
  return list('changeRequests').filter((r) => r.status === 'pending').sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt))).map((r) => ({
    ...r, userName: displayName(r.userId), fieldLabel: FIELD_LABELS[r.field],
    current: r.field === 'jobTitle' ? S.team.get(r.userId)?.jobTitle : r.field === 'name' ? displayName(r.userId) : r.field === 'email' ? profiles[r.userId]?.email : '',
  }));
});
route('POST', '/users/change-requests/:id/:decision', async (me, body, p) => {
  need(me, 'manageUsers');
  const r = S.changeRequests.get(p.id);
  if (!r || r.status !== 'pending') fail(404, 'الطلب غير موجود أو تم الرد عليه');
  const approve = p.decision === 'approve';
  if (approve && r.field === 'email') fail(400, 'البريد مرتبط بحساب Claude للموظف ولا يتغير من هنا. ارفض الطلب ووضّح له.');
  if (approve && S.team.has(r.userId)) {
    if (r.field === 'name' && r.value) await patchDoc('team', r.userId, { displayName: r.value.slice(0, 100) });
    if (r.field === 'jobTitle') await patchDoc('team', r.userId, { jobTitle: (r.value || '').slice(0, 80) });
  }
  await patchDoc('changeRequests', r.id, { status: approve ? 'approved' : 'rejected', decidedBy: me.id, decidedAt: now() });
  await notify({ userId: r.userId, actorId: me.id, type: 'request_decided', title: approve ? `تمت الموافقة على تعديل ${FIELD_LABELS[r.field]}` : `تم رفض طلب تعديل ${FIELD_LABELS[r.field]}`, body: `${r.value ? `القيمة المطلوبة: ${r.value}\n` : ''}بواسطة: ${me.name}`, link: '#profile' });
  return { ok: true };
});

// my own settings
route('PATCH', '/me', async (me, body) => {
  const ch = {};
  if (body.notifyPrefs) ch.notifyPrefs = body.notifyPrefs;
  if (body.uiPrefs) ch.uiPrefs = { ...(prefs.uiPrefs || {}), savedRanges: (body.uiPrefs.savedRanges || []).slice(0, 20) };
  await savePrefs(ch);
  return { ok: true };
});
route('PUT', '/me/avatar', async (me, body) => {
  if (body.image === null) { await put('profiles', { id: me.id, avatar: null, updatedAt: now() }); return { avatarVersion: null }; }
  if (typeof body.image !== 'string' || !body.image.startsWith('data:image/jpeg;base64,')) fail(400, 'الصورة لازم تكون بصيغة JPEG');
  if (body.image.length > 200 * 1024) fail(400, 'الصورة كبيرة، اختر صورة أصغر');
  await put('profiles', { id: me.id, avatar: body.image, updatedAt: now() });
  return { avatarVersion: now() };
});
route('POST', '/me/change-requests', async (me, body) => {
  if (!FIELD_LABELS[body.field]) fail(400, 'اختر وش تبي تعدّل');
  const value = str(body.value, 'القيمة الجديدة');
  if (body.field !== 'other' && !value) fail(400, 'اكتب القيمة الجديدة');
  if (list('changeRequests').filter((r) => r.userId === me.id && r.status === 'pending').length >= 5) fail(400, 'عندك طلبات كثيرة بانتظار الرد');
  const r = await put('changeRequests', { id: newId(), userId: me.id, field: body.field, value, note: str(body.note, 'ملاحظة', { max: 500 }), status: 'pending', createdAt: now() });
  await notifyWhere('manageUsers', { actorId: me.id, type: 'change_request', title: `${me.name} يطلب تعديل ${FIELD_LABELS[body.field]}`, body: [value && `القيمة المطلوبة: ${value}`, r.note && `ملاحظة: ${r.note}`].filter(Boolean).join('\n'), link: '#settings/team' });
  return { id: r.id };
});

// reports and favourites
route('POST', '/reports', async (me, body) => {
  need(me, 'customReports');
  return put('reportDefs', { id: newId(), name: str(body.name, 'اسم التقرير', { required: true, max: 120 }), config: clean(body.config || {}), createdBy: me.id, workspaceId: me.workspaceId, createdAt: now() });
});
route('PATCH', '/reports/:id', async (me, body, p) => {
  need(me, 'customReports');
  if (!S.reportDefs.has(p.id)) fail(404, 'التقرير غير موجود');
  const ch = {};
  if ('name' in body) ch.name = str(body.name, 'اسم التقرير', { required: true, max: 120 });
  if (body.config) ch.config = clean(body.config);
  return patchDoc('reportDefs', p.id, ch);
});
route('DELETE', '/reports/:id', async (me, body, p) => { need(me, 'customReports'); await remove('reportDefs', p.id); return { ok: true }; });
route('PUT', '/reports/favorites/:key', async (me, body, p) => { const key = decodeURIComponent(p.key); await savePrefs({ favorites: [...new Set([...(prefs.favorites || []), key])] }); return { ok: true }; });
route('DELETE', '/reports/favorites/:key', async (me, body, p) => { const key = decodeURIComponent(p.key); await savePrefs({ favorites: (prefs.favorites || []).filter((x) => x !== key) }); return { ok: true }; });

// WhatsApp templates
route('POST', '/templates', async (me, body) => { need(me, 'manageTemplates'); return put('templates', { id: newId(), name: str(body.name, 'اسم القالب', { required: true, max: 100 }), body: str(body.body, 'نص الرسالة', { required: true, max: 2000 }), workspaceId: me.workspaceId, createdAt: now() }); });
route('PATCH', '/templates/:id', async (me, body, p) => { need(me, 'manageTemplates'); if (!S.templates.has(p.id)) fail(404, 'القالب غير موجود'); return patchDoc('templates', p.id, { name: str(body.name, 'اسم القالب', { required: true, max: 100 }), body: str(body.body, 'نص الرسالة', { required: true, max: 2000 }) }); });
route('DELETE', '/templates/:id', async (me, body, p) => { need(me, 'manageTemplates'); await remove('templates', p.id); return { ok: true }; });

// workspaces
route('POST', '/workspaces', async (me, body) => {
  if (me.role !== 'admin') fail(403, 'إنشاء المساحات لمدير النظام فقط');
  if (!S.workspaces.size) await put('workspaces', { ...DEFAULT_WS, createdAt: now() });
  const w = await put('workspaces', { id: newId(), name: str(body.name, 'اسم المساحة', { required: true, max: 80 }), settings: {}, createdAt: now() });
  for (const t of list('templates').filter((x) => wsOf(x) === me.workspaceId && !x.deleted)) await put('templates', { id: newId(), name: t.name, body: t.body, workspaceId: w.id, createdAt: now() });
  return { id: w.id, name: w.name, settings: {} };
});
route('PATCH', '/workspaces/current', async (me, body) => {
  need(me, 'manageWorkspace');
  const cur = S.workspaces.get(me.workspaceId) || { ...DEFAULT_WS, createdAt: now() };
  const ch = { ...cur };
  if ('name' in body) ch.name = str(body.name, 'اسم المساحة', { required: true, max: 80 });
  if (body.settings) {
    const s = body.settings;
    const labels = (obj, keys) => Object.fromEntries(keys.map((k) => [k, String(obj?.[k] || '').trim().slice(0, 40)]).filter(([, v]) => v));
    const items = (arr) => [...new Set((arr || []).map((v) => String(v).trim().slice(0, 60)).filter(Boolean))].slice(0, 40);
    ch.settings = s.reset ? {} : {
      ...(cur.settings || {}),
      ...(s.stageLabels ? { stageLabels: labels(s.stageLabels, DEAL_STAGES.map((x) => x.key)) } : {}),
      ...(s.statusLabels ? { statusLabels: labels(s.statusLabels, LEAD_STATUSES.map((x) => x.key)) } : {}),
      ...(s.sources ? { sources: items(s.sources) } : {}),
      ...(s.lossReasons ? { lossReasons: items(s.lossReasons) } : {}),
    };
  }
  const w = await put('workspaces', ch);
  return { id: w.id, name: w.name, settings: w.settings || {} };
});

// ---------- transport ----------
async function handle(method, path, body) {
  try {
    ready ||= init();
    await ready;
    const r = routes.find((x) => x.method === method && x.re.test(path.split('?')[0]));
    if (!r) fail(404, 'غير موجود');
    const params = path.split('?')[0].match(r.re).groups || {};
    const open = path.startsWith('/auth/');
    let me = null;
    if (!open) {
      if (sessionStorage.getItem(SIGNED_OUT_KEY) === '1') fail(401, 'سجّل دخولك أولاً');
      me = currentUser();
      if (!me) fail(401, 'سجّل دخولك أولاً');
    }
    const data = await r.fn(me, body || {}, params);
    return { status: method === 'POST' && !open ? 201 : 200, data };
  } catch (e) {
    if (e instanceof ApiError) throw e;
    return { status: e.status || 500, data: { error: e.status ? e.message : 'صار خطأ غير متوقع. حاول مرة ثانية', code: e.code } };
  }
}
setTransport(handle);
