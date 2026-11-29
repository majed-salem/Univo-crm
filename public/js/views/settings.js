import { $, $$, esc, icon } from '../lib/dom.js';
import { ago } from '../lib/format.js';
import * as api from '../lib/api.js';
import { ui, data, can, avatar, reload, rerender } from '../state.js';
import { ROLES, PERMISSIONS, ROLE_PERMISSIONS, NOTIFICATION_TYPES, DEAL_STAGES, LEAD_STATUSES, JOB_TITLES, effectivePermissions, label } from '../shared/constants.js';
import { stageLabel, statusLabel, sources, lossReasons } from '../labels.js';
import { onClick, onChange } from '../actions.js';
import { showModal, closeModal, openForm, confirmClick } from '../ui/modal.js';
import { toast } from '../ui/toast.js';
import { TEMPLATE_VARS } from '../ui/whatsapp.js';
import '../ui/profile.js';

let team = null;      // full employee list (with emails), loaded only for user managers
let requests = null;  // pending change requests from employees
let loading = false;

async function loadTeam() {
  if (loading) return;
  loading = true;
  try {
    [team, requests] = await Promise.all([api.get('/users'), api.get('/users/change-requests/pending')]);
  } catch (e) { toast(e.message); } finally { loading = false; rerender(); }
}

const tabs = () => [
  ['account', 'ملفي', true],
  ['team', 'الموظفين والصلاحيات', can('manageUsers')],
  ['workspace', 'المساحة والمسميات', can('manageWorkspace')],
  ['templates', 'قوالب واتساب', can('manageTemplates')],
].filter((t) => t[2]);

export function render() {
  const available = tabs();
  if (!available.some((t) => t[0] === ui.F.setTab)) ui.F.setTab = 'account';
  const body = { account, team: teamTab, workspace: workspaceTab, templates: templatesTab }[ui.F.setTab]();
  return `<div class="tabs">${available.map((t) => `<button data-act="setF" data-k="setTab" data-v="${t[0]}" aria-pressed="${ui.F.setTab === t[0]}">${t[1]}</button>`).join('')}</div>${body}`;
}

// ---------- my profile ----------
function account() {
  const me = data.me;
  const prefs = me.notifyPrefs?.email || {};
  const types = NOTIFICATION_TYPES.filter((t) => t.key !== 'change_request' || can('manageUsers'));
  return `<div class="grid two">
    <div class="panel"><div class="panel-h"><h2>ملفي</h2></div><div class="panel-b" style="display:flex;flex-direction:column;gap:14px">
      <div style="display:flex;gap:14px;align-items:center">${avatar(me, 72)}<div style="display:flex;flex-direction:column;gap:6px">
        <label class="btn sm">${icon('edit', 14)}تغيير الصورة<input type="file" id="avatarFile" accept="image/*" hidden></label></div></div>
      <dl class="info">
        <div><dt>الاسم</dt><dd>${esc(me.name)}</dd></div><div><dt>المسمى الوظيفي</dt><dd>${esc(me.jobTitle || '—')}</dd></div>
        <div><dt>البريد الإلكتروني</dt><dd dir="ltr" style="text-align:right">${esc(me.email)}</dd></div><div><dt>الدور</dt><dd>${label(ROLES, me.role)}</dd></div>
      </dl>
      <div class="rs" style="white-space:normal">الاسم والبريد والمسمى الوظيفي يعدّلها المدير فقط.</div>
      <div class="toolbar"><button class="btn" data-act="requestChange">${icon('edit', 15)}طلب تعديل بياناتي</button>${!api.hasPasswords() ? '' : `<button class="btn" data-act="changePassword">${icon('lock', 15)}تغيير كلمة المرور</button>`}<button class="btn danger" data-act="logout">${icon('logout', 15)}تسجيل الخروج</button></div>
    </div></div>
    ${api.isEmbedded() ? '<div class="panel"><div class="panel-h"><h2>الإشعارات</h2></div><div class="panel-b"><div class="note">الإشعارات توصلك داخل المنصة (الجرس). إشعارات البريد الإلكتروني متاحة في النسخة المستضافة على خادمك.</div></div></div>' : `<div class="panel"><div class="panel-h"><h2>إشعارات البريد الإلكتروني</h2></div><div class="panel-b">
      ${types.map((t) => `<label class="switch-row"><span>${t.label}</span><input type="checkbox" class="chk" data-pref="${t.key}" ${prefs[t.key] ?? t.emailDefault ? 'checked' : ''}></label>`).join('')}
      <div class="rs" style="white-space:normal;padding-top:8px">إشعارات المنصة (الجرس) توصلك دائماً. هنا تختار وش يوصلك على الإيميل كمان.</div>
    </div></div>`}
  </div>`;
}

// ---------- team & permissions ----------
function teamTab() {
  if (!team) { loadTeam(); return '<div class="empty">جارٍ التحميل…</div>'; }
  const pending = (requests || []).map((r) => `<div class="row" style="cursor:default">${avatar(data.users.find((u) => u.id === r.userId), 32)}
      <div class="grow"><div class="rt" style="white-space:normal">${esc(r.userName)} يطلب تعديل ${esc(r.fieldLabel)}</div>
      <div class="rs" style="white-space:normal">${r.field !== 'other' ? `من «${esc(r.current || '—')}» إلى «${esc(r.value)}»` : ''}${r.note ? ` · ${esc(r.note)}` : ''} · ${ago(r.createdAt)}</div></div>
      <button class="btn sm pri" data-act="decideRequest" data-id="${r.id}" data-d="approve">موافقة</button><button class="btn sm" data-act="decideRequest" data-id="${r.id}" data-d="reject">رفض</button></div>`).join('');
  const rows = team.map((u) => `<tr>
      <td><div class="me">${avatar(u, 34)}<div style="min-width:0"><div class="rt">${esc(u.name)}${u.id === data.me.id ? ' <span class="pill">أنت</span>' : ''}</div><div class="rs" dir="ltr" style="text-align:right">${esc(u.email)}</div></div></div></td>
      <td>${esc(u.jobTitle || '—')}</td>
      <td><span class="pill ${u.role === 'admin' ? 'acc' : ''}">${label(ROLES, u.role)}</span></td>
      <td>${u.active ? (u.mustChangePassword ? '<span class="pill warn">بانتظار أول دخول</span>' : '<span class="pill good">نشط</span>') : '<span class="pill bad">موقوف</span>'}</td>
      <td>${u.lastLoginAt ? ago(u.lastLoginAt) : '—'}</td>
      <td><div class="toolbar">
        <button class="btn sm" data-act="editUser" data-id="${u.id}">${icon('edit', 14)}تعديل</button>
        ${!api.hasPasswords() ? '' : `<button class="btn sm" data-act="resetUserPassword" data-id="${u.id}">${icon('lock', 14)}كلمة مرور جديدة</button>`}
        ${u.id !== data.me.id ? `<button class="btn sm ${u.active ? 'danger' : ''}" data-act="toggleUserActive" data-id="${u.id}">${u.active ? 'إيقاف' : 'تفعيل'}</button>` : ''}
      </div></td></tr>`).join('');
  return `${pending ? `<div class="panel"><div class="panel-h"><h2>طلبات تعديل بانتظارك</h2><span class="pill warn num">${requests.length}</span></div><div class="panel-b list">${pending}</div></div>` : ''}
  <div class="toolbar"><span class="rs" style="white-space:normal">${api.isEmbedded() && !api.hasPasswords() ? 'أضف الموظف ببريده في منظمتك، ثم شارك معه رابط الصفحة من زر Share بصلاحية Contributor.' : 'كل موظف يدخل بإيميله وكلمة مروره. أول دخول يطلب منه تغيير كلمة المرور المؤقتة.'}</span><span class="grow"></span><button class="btn pri" data-act="addUser">${icon('plus', 15)}إضافة موظف</button></div>
  <div class="panel tbl-wrap"><table><thead><tr><th>الموظف</th><th>المسمى الوظيفي</th><th>الدور</th><th>الحالة</th><th>آخر دخول</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>`;
}

function permChecks(perms, disabled) {
  return `<div class="perm-grid" id="permGrid">${PERMISSIONS.map((p) => `<label title="${esc(p.hint || '')}"><input type="checkbox" class="chk" data-perm="${p.key}" ${perms[p.key] ? 'checked' : ''} ${disabled ? 'disabled' : ''}>${p.label}</label>`).join('')}</div>`;
}

function userDialog(u) {
  const isNew = !u;
  const role = u?.role || 'sales';
  const perms = u ? u.perms : effectivePermissions(role);
  const self = u?.id === data.me.id;
  const memberOf = u?.workspaceIds || [data.workspace.id];
  showModal(`<h2>${isNew ? 'إضافة موظف' : `تعديل ${esc(u.name)}`}</h2>
    <form id="userForm" novalidate><div class="form">
      <label>الاسم *<input id="u_name" value="${esc(u?.name || '')}" maxlength="100"></label>
      <label>البريد الإلكتروني *<input id="u_email" type="email" dir="ltr" style="text-align:right" value="${esc(u?.email || '')}"></label>
      <label>المسمى الوظيفي<input id="u_title" list="dl_titles" value="${esc(u?.jobTitle || '')}" maxlength="80" placeholder="مثال: قائد فريق"><datalist id="dl_titles">${JOB_TITLES.map((t) => `<option value="${esc(t)}">`).join('')}</datalist></label>
      <label>الدور في المنصة<select id="u_role" ${self ? 'disabled' : ''}>${ROLES.map((r) => `<option value="${r.key}" ${r.key === role ? 'selected' : ''}>${r.label}</option>`).join('')}</select></label>
      <div class="full"><div class="rs" style="margin-bottom:6px">الصلاحيات (تتغير تلقائياً حسب الدور، وتقدر تعدّلها)</div>${permChecks(perms, role === 'admin')}</div>
      ${data.workspaces.length > 1 ? `<div class="full"><div class="rs" style="margin-bottom:6px">المساحات اللي يشتغل فيها${role === 'admin' ? ' (مدير النظام يدخل كل المساحات)' : ''}</div><div class="perm-grid" id="wsGrid">${data.workspaces.map((w) => `<label><input type="checkbox" class="chk" data-ws="${esc(w.id)}" ${memberOf.includes(w.id) ? 'checked' : ''}>${esc(w.name)}</label>`).join('')}</div></div>` : ''}
      ${isNew && !api.isEmbedded() ? '<label class="check full"><input type="checkbox" id="u_send" checked>أرسل له بيانات الدخول على الإيميل</label>' : ''}
      <div class="err" id="formErr"></div>
    </div><div class="form-foot"><button type="button" class="btn" data-act="closeModal">إلغاء</button><button class="btn pri" type="submit">${isNew ? 'إضافة' : 'حفظ'}</button></div></form>`);
  $('#userForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const r = $('#u_role').value;
    const chosen = Object.fromEntries($$('#permGrid [data-perm]').map((el) => [el.dataset.perm, el.checked]));
    const overrides = {};
    if (r !== 'admin') for (const p of PERMISSIONS) if (chosen[p.key] !== !!ROLE_PERMISSIONS[r][p.key]) overrides[p.key] = chosen[p.key];
    const body = { name: $('#u_name').value.trim(), email: $('#u_email').value.trim(), jobTitle: $('#u_title').value.trim(), role: r, permissions: overrides };
    const wsChecks = $$('#wsGrid [data-ws]');
    if (wsChecks.length) body.workspaceIds = wsChecks.filter((c) => c.checked).map((c) => c.dataset.ws);
    if (self) delete body.role;
    try {
      if (isNew) {
        const res = await api.post('/users', { ...body, sendEmail: !!$('#u_send')?.checked });
        await Promise.all([loadTeam(), reload()]);
        if (res.tempPassword) showCredentials(res.user, res.tempPassword, res.emailed);
        else { closeModal(); toast('تمت إضافة الموظف. شارك معه رابط الصفحة'); }
      } else {
        await api.patch(`/users/${u.id}`, body);
        closeModal();
        await Promise.all([loadTeam(), reload()]);
        toast('تم الحفظ');
      }
    } catch (err) { $('#formErr').textContent = err.message; }
  });
}

function showCredentials(user, password, emailed) {
  showModal(`<h2>بيانات دخول ${esc(user.name)}</h2><div class="form">
    <div class="full">البريد: <b dir="ltr">${esc(user.email)}</b></div>
    <div class="full"><div class="rs" style="margin-bottom:6px">كلمة المرور المؤقتة (تظهر مرة وحدة فقط)</div><div class="secret" id="tempPw">${esc(password)}</div></div>
    <div class="full rs" style="white-space:normal">${emailed ? 'أرسلنا البيانات على إيميله.' : 'البريد غير مفعّل في الخادم، أرسل البيانات للموظف بنفسك.'} أول ما يدخل بيطلب منه يغيّر كلمة المرور.</div>
  </div><div class="form-foot"><button class="btn" data-act="copyTempPassword">نسخ كلمة المرور</button><button class="btn pri" data-act="closeModal">تم</button></div>`);
}

// ---------- workspace: name, renamed stages/statuses, lists ----------
function workspaceTab() {
  const ws = data.workspace;
  const lines = (arr) => esc(arr.join('\n'));
  return `<div class="grid two">
    <div class="panel"><div class="panel-h"><h2>المساحة الحالية</h2></div><div class="panel-b" style="display:flex;flex-direction:column;gap:12px">
      <label class="flabel">اسم المساحة<input class="field" id="wsNameInput" value="${esc(ws.name)}" maxlength="80"></label>
      <div class="rs" style="white-space:normal">مثال: «متجر الملابس» أو «المقاولات». كل مساحة لها عملاؤها وصفقاتها وتقاريرها ومسمياتها.</div>
      ${data.me.role === 'admin' ? `<div class="toolbar"><button class="btn" data-act="newWorkspace">${icon('plus', 15)}مساحة جديدة</button><span class="rs">عندك ${data.workspaces.length} ${data.workspaces.length > 1 ? 'مساحات' : 'مساحة'}. تنقل بينها من صورتك.</span></div>` : ''}
    </div></div>
    <div class="panel"><div class="panel-h"><h2>أسماء مراحل الصفقات</h2></div><div class="panel-b form" style="padding:12px 16px">
      ${DEAL_STAGES.map((s) => `<label>${esc(s.label)} (الافتراضي)<input data-stage="${s.key}" value="${esc(stageLabel(s.key))}" maxlength="40"></label>`).join('')}
    </div></div>
    <div class="panel"><div class="panel-h"><h2>أسماء حالات الليد</h2></div><div class="panel-b form" style="padding:12px 16px">
      ${LEAD_STATUSES.map((s) => `<label>${esc(s.label)} (الافتراضي)<input data-status="${s.key}" value="${esc(statusLabel(s.key))}" maxlength="40"></label>`).join('')}
    </div></div>
    <div class="panel"><div class="panel-h"><h2>القوائم</h2></div><div class="panel-b form" style="padding:12px 16px">
      <label class="full">مصادر العملاء (كل مصدر في سطر)<textarea id="wsSources" rows="6">${lines(sources())}</textarea></label>
      <label class="full">أسباب خسارة الصفقات (كل سبب في سطر)<textarea id="wsLoss" rows="5">${lines(lossReasons())}</textarea></label>
    </div></div>
  </div>
  <div class="toolbar"><button class="btn pri" data-act="saveWorkspace">حفظ التغييرات</button><button class="btn" data-act="resetWorkspaceLabels">إرجاع المسميات الافتراضية</button></div>`;
}

// ---------- templates ----------
function templatesTab() {
  return `<div class="toolbar"><span class="rs">القوالب تتعبّى تلقائياً ببيانات العميل وقت الإرسال.</span><span class="grow"></span><button class="btn pri" data-act="templateNew">قالب جديد</button></div>
  <div class="panel"><div class="panel-b">${data.templates.map((t) => `<div class="tpl"><div class="sec-h"><b>${esc(t.name)}</b><span class="toolbar"><button class="btn sm" data-act="templateEdit" data-id="${t.id}">تعديل</button><button class="btn sm danger" data-act="templateDelete" data-id="${t.id}">حذف</button></span></div><div class="wa-preview">${esc(t.body)}</div></div>`).join('') || '<div class="empty">ما فيه قوالب</div>'}</div></div>`;
}
function templateDialog(t) {
  openForm({
    title: t ? 'تعديل القالب' : 'قالب واتساب جديد', values: t || {},
    fields: [{ k: 'name', l: 'اسم القالب', req: true, full: true }, { k: 'body', l: 'نص الرسالة', type: 'textarea', req: true, full: true, rows: 5, vars: TEMPLATE_VARS, hint: 'اضغط على الأزرار لإدراج بيانات العميل في مكان المؤشر.' }],
    onSave: async (v) => {
      try { await (t ? api.patch(`/templates/${t.id}`, v) : api.post('/templates', v)); await reload(); toast('تم حفظ القالب'); return true; }
      catch (e) { $('#formErr').textContent = e.message; return false; }
    },
  });
}

// ---------- events ----------
onChange((el) => {
  if (el.dataset.pref) {
    const email = { ...(data.me.notifyPrefs?.email || {}), [el.dataset.pref]: el.checked };
    api.patch('/me', { notifyPrefs: { email } })
      .then(() => { data.me.notifyPrefs = { email }; toast('تم الحفظ'); })
      .catch((e) => { el.checked = !el.checked; toast(e.message); });
    return true;
  }
  if (el.id === 'u_role') {
    const perms = effectivePermissions(el.value);
    $$('#permGrid [data-perm]').forEach((c) => { c.checked = !!perms[c.dataset.perm]; c.disabled = el.value === 'admin'; });
    return true;
  }
  return false;
});

const splitLines = (v) => v.split('\n').map((x) => x.trim()).filter(Boolean);

onClick({
  changePassword() {
    openForm({
      title: 'تغيير كلمة المرور', submit: 'تغيير',
      fields: [
        { k: 'currentPassword', l: 'كلمة المرور الحالية', type: 'password', req: true, full: true, autocomplete: 'current-password' },
        { k: 'newPassword', l: 'كلمة المرور الجديدة', type: 'password', req: true, full: true, autocomplete: 'new-password', hint: '8 أحرف أو أكثر، فيها حروف وأرقام' },
      ],
      onSave: async (v) => { try { await api.post('/auth/change-password', v); toast('تم تغيير كلمة المرور'); return true; } catch (e) { $('#formErr').textContent = e.message; return false; } },
    });
  },
  addUser() { userDialog(null); },
  editUser(el) { userDialog(team.find((u) => u.id === el.dataset.id)); },
  async decideRequest(el) {
    try { await api.post(`/users/change-requests/${el.dataset.id}/${el.dataset.d}`); await Promise.all([loadTeam(), reload()]); toast(el.dataset.d === 'approve' ? 'تمت الموافقة وتعديل البيانات' : 'تم رفض الطلب'); }
    catch (e) { toast(e.message); }
  },
  resetUserPassword(el) {
    const u = team.find((x) => x.id === el.dataset.id);
    confirmClick(el, async () => {
      try { const r = await api.post(`/users/${u.id}/reset-password`, { sendEmail: true }); await loadTeam(); showCredentials(u, r.tempPassword, r.emailed); } catch (e) { toast(e.message); }
    }, 'تأكيد؟ بيخرج من كل الأجهزة');
  },
  toggleUserActive(el) {
    const u = team.find((x) => x.id === el.dataset.id);
    const go = async () => { try { await api.patch(`/users/${u.id}`, { active: !u.active }); await Promise.all([loadTeam(), reload()]); toast(u.active ? 'تم إيقاف الحساب' : 'تم تفعيل الحساب'); } catch (e) { toast(e.message); } };
    if (u.active) confirmClick(el, go, 'تأكيد الإيقاف؟'); else go();
  },
  copyTempPassword() {
    const v = $('#tempPw')?.textContent || '';
    if (navigator.clipboard) navigator.clipboard.writeText(v).then(() => toast('تم النسخ'), () => toast('حدد النص وانسخه')); else toast('حدد النص وانسخه');
  },
  async saveWorkspace() {
    const stageLabels = Object.fromEntries($$('[data-stage]').map((i) => [i.dataset.stage, i.value.trim()]));
    const statusLabels = Object.fromEntries($$('[data-status]').map((i) => [i.dataset.status, i.value.trim()]));
    const settings = { stageLabels, statusLabels, sources: splitLines($('#wsSources').value), lossReasons: splitLines($('#wsLoss').value) };
    try { await api.patch('/workspaces/current', { name: $('#wsNameInput').value.trim(), settings }); await reload(); toast('تم حفظ إعدادات المساحة'); } catch (e) { toast(e.message); }
  },
  resetWorkspaceLabels(el) {
    confirmClick(el, async () => {
      try { await api.patch('/workspaces/current', { settings: { reset: true } }); await reload(); toast('رجعت المسميات الافتراضية'); } catch (e) { toast(e.message); }
    }, 'تأكيد؟');
  },
  newWorkspace() {
    openForm({
      title: 'مساحة عمل جديدة', submit: 'إنشاء',
      note: 'المساحة الجديدة تبدأ فاضية (بدون عملاء)، وتنسخ قوالب واتساب من المساحة الحالية. حدد الموظفين اللي يدخلونها من شاشة الموظفين.',
      fields: [{ k: 'name', l: 'اسم المساحة', req: true, full: true }],
      onSave: async (v) => {
        try {
          const w = await api.post('/workspaces', v);
          api.setWorkspaceId(w.id);
          await reload();
          toast(`تم إنشاء ${w.name} وانتقلت لها`);
          return true;
        } catch (e) { $('#formErr').textContent = e.message; return false; }
      },
    });
  },
  templateNew() { templateDialog(null); },
  templateEdit(el) { templateDialog(data.templates.find((t) => t.id === el.dataset.id)); },
  templateDelete(el) {
    confirmClick(el, async () => { try { await api.del(`/templates/${el.dataset.id}`); await reload(); toast('تم حذف القالب'); } catch (e) { toast(e.message); } }, 'تأكيد؟');
  },
});

export const resetTeamCache = () => { team = null; requests = null; };
