import { $, $$, esc, icon, initials } from '../lib/dom.js';
import { ago } from '../lib/format.js';
import * as api from '../lib/api.js';
import { ui, data, can, reload, rerender } from '../state.js';
import { ROLES, PERMISSIONS, ROLE_PERMISSIONS, NOTIFICATION_TYPES, effectivePermissions, label } from '../shared/constants.js';
import { onClick, onChange } from '../actions.js';
import { showModal, closeModal, openForm, confirmClick } from '../ui/modal.js';
import { toast } from '../ui/toast.js';
import { TEMPLATE_VARS } from '../ui/whatsapp.js';

let team = null; // full employee list (with emails), loaded only for user managers
let teamLoading = false;

async function loadTeam() {
  if (teamLoading) return;
  teamLoading = true;
  try { team = await api.get('/users'); } catch (e) { toast(e.message); } finally { teamLoading = false; rerender(); }
}

const tabs = () => [
  ['account', 'حسابي', true],
  ['team', 'الموظفين والصلاحيات', can('manageUsers')],
  ['templates', 'قوالب واتساب', can('manageTemplates')],
].filter((t) => t[2]);

export function render() {
  const available = tabs();
  if (!available.some((t) => t[0] === ui.F.setTab)) ui.F.setTab = 'account';
  const body = { account, team: teamTab, templates: templatesTab }[ui.F.setTab]();
  return `<div class="tabs">${available.map((t) => `<button data-act="setF" data-k="setTab" data-v="${t[0]}" aria-pressed="${ui.F.setTab === t[0]}">${t[1]}</button>`).join('')}</div>${body}`;
}

// ---------- my account ----------
function account() {
  const me = data.me;
  const prefs = me.notifyPrefs?.email || {};
  return `<div class="grid two">
    <div class="panel"><div class="panel-h"><h2>بياناتي</h2></div><div class="panel-b" style="display:flex;flex-direction:column;gap:12px">
      <div class="me" style="border:0;padding:0"><span class="av">${esc(initials(me.name))}</span><div><div class="rt">${esc(me.name)}</div><div class="rs" dir="ltr" style="text-align:right">${esc(me.email)}</div></div><span class="pill acc" style="margin-inline-start:auto">${label(ROLES, me.role)}</span></div>
      <div class="toolbar"><button class="btn" data-act="editMyName">${icon('edit', 15)}تعديل الاسم</button><button class="btn" data-act="changePassword">${icon('lock', 15)}تغيير كلمة المرور</button></div>
    </div></div>
    <div class="panel"><div class="panel-h"><h2>إشعارات البريد الإلكتروني</h2></div><div class="panel-b">
      ${NOTIFICATION_TYPES.map((t) => `<label class="switch-row"><span>${t.label}</span><input type="checkbox" class="chk" data-pref="${t.key}" ${prefs[t.key] ?? t.emailDefault ? 'checked' : ''}></label>`).join('')}
      <div class="rs" style="white-space:normal;padding-top:8px">إشعارات المنصة (الجرس) توصلك دائماً. هنا تختار وش يوصلك على الإيميل كمان.</div>
    </div></div>
  </div>`;
}

// ---------- team & permissions ----------
function teamTab() {
  if (!team) { loadTeam(); return '<div class="empty">جارٍ التحميل…</div>'; }
  const rows = team.map((u) => `<tr>
      <td><div class="me" style="border:0;padding:0"><span class="av">${esc(initials(u.name))}</span><div style="min-width:0"><div class="rt">${esc(u.name)}${u.id === data.me.id ? ' <span class="pill">أنت</span>' : ''}</div><div class="rs" dir="ltr" style="text-align:right">${esc(u.email)}</div></div></div></td>
      <td><span class="pill ${u.role === 'admin' ? 'acc' : ''}">${label(ROLES, u.role)}</span></td>
      <td>${u.active ? (u.mustChangePassword ? '<span class="pill warn">بانتظار أول دخول</span>' : '<span class="pill good">نشط</span>') : '<span class="pill bad">موقوف</span>'}</td>
      <td>${u.lastLoginAt ? ago(u.lastLoginAt) : '—'}</td>
      <td><div class="toolbar">
        <button class="btn sm" data-act="editUser" data-id="${u.id}">${icon('edit', 14)}الصلاحيات</button>
        <button class="btn sm" data-act="resetUserPassword" data-id="${u.id}">${icon('lock', 14)}كلمة مرور جديدة</button>
        ${u.id !== data.me.id ? `<button class="btn sm ${u.active ? 'danger' : ''}" data-act="toggleUserActive" data-id="${u.id}">${u.active ? 'إيقاف' : 'تفعيل'}</button>` : ''}
      </div></td></tr>`).join('');
  return `<div class="toolbar"><span class="rs">كل موظف يدخل بإيميله وكلمة مروره. أول دخول يطلب منه تغيير كلمة المرور المؤقتة.</span><span class="grow"></span><button class="btn pri" data-act="addUser">${icon('plus', 15)}إضافة موظف</button></div>
  <div class="panel tbl-wrap"><table><thead><tr><th>الموظف</th><th>الدور</th><th>الحالة</th><th>آخر دخول</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>`;
}

function permChecks(perms, disabled) {
  return `<div class="perm-grid" id="permGrid">${PERMISSIONS.map((p) => `<label title="${esc(p.hint || '')}"><input type="checkbox" class="chk" data-perm="${p.key}" ${perms[p.key] ? 'checked' : ''} ${disabled ? 'disabled' : ''}>${p.label}</label>`).join('')}</div>`;
}

function userDialog(u) {
  const isNew = !u;
  const role = u?.role || 'sales';
  const perms = u ? u.perms : effectivePermissions(role);
  const self = u?.id === data.me.id;
  showModal(`<h2>${isNew ? 'إضافة موظف' : `صلاحيات ${esc(u.name)}`}</h2>
    <form id="userForm" novalidate><div class="form">
      <label>الاسم *<input id="u_name" value="${esc(u?.name || '')}" maxlength="100"></label>
      <label>البريد الإلكتروني *<input id="u_email" type="email" dir="ltr" style="text-align:right" value="${esc(u?.email || '')}"></label>
      <label class="full">الدور<select id="u_role" ${self ? 'disabled' : ''}>${ROLES.map((r) => `<option value="${r.key}" ${r.key === role ? 'selected' : ''}>${r.label}</option>`).join('')}</select></label>
      <div class="full"><div class="rs" style="margin-bottom:6px">الصلاحيات (تتغير تلقائياً حسب الدور، وتقدر تعدّلها)</div>${permChecks(perms, role === 'admin')}</div>
      ${isNew ? '<label class="check full"><input type="checkbox" id="u_send" checked>أرسل له بيانات الدخول على الإيميل</label>' : ''}
      <div class="err" id="formErr"></div>
    </div><div class="form-foot"><button type="button" class="btn" data-act="closeModal">إلغاء</button><button class="btn pri" type="submit">${isNew ? 'إضافة' : 'حفظ'}</button></div></form>`);
  $('#userForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const r = $('#u_role').value;
    const chosen = Object.fromEntries($$('#permGrid [data-perm]').map((el) => [el.dataset.perm, el.checked]));
    const defaults = ROLE_PERMISSIONS[r];
    const overrides = {};
    if (r !== 'admin') for (const p of PERMISSIONS) if (chosen[p.key] !== !!defaults[p.key]) overrides[p.key] = chosen[p.key];
    const body = { name: $('#u_name').value.trim(), email: $('#u_email').value.trim(), role: r, permissions: overrides };
    if (self) delete body.role;
    try {
      if (isNew) {
        const res = await api.post('/users', { ...body, sendEmail: $('#u_send').checked });
        await loadTeam();
        await reload();
        showCredentials(res.user, res.tempPassword, res.emailed);
      } else {
        await api.patch(`/users/${u.id}`, body);
        closeModal();
        await loadTeam();
        await reload();
        toast('تم حفظ الصلاحيات');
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

// ---------- templates ----------
function templatesTab() {
  return `<div class="toolbar"><span class="rs">المتغيرات اللي تنستبدل تلقائياً: <span dir="ltr">${TEMPLATE_VARS.join('  ')}</span></span><span class="grow"></span><button class="btn pri" data-act="templateNew">قالب جديد</button></div>
  <div class="panel"><div class="panel-b">${data.templates.map((t) => `<div class="tpl"><div class="sec-h"><b>${esc(t.name)}</b><span class="toolbar"><button class="btn sm" data-act="templateEdit" data-id="${t.id}">تعديل</button><button class="btn sm danger" data-act="templateDelete" data-id="${t.id}">حذف</button></span></div><div class="wa-preview">${esc(t.body)}</div></div>`).join('') || '<div class="empty">ما فيه قوالب</div>'}</div></div>`;
}
function templateDialog(t) {
  openForm({
    title: t ? 'تعديل القالب' : 'قالب واتساب جديد', values: t || {},
    fields: [{ k: 'name', l: 'اسم القالب', req: true, full: true }, { k: 'body', l: 'نص الرسالة', type: 'textarea', req: true, full: true, rows: 5, hint: `المتغيرات: ${TEMPLATE_VARS.join(' ')}` }],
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

onClick({
  editMyName() {
    openForm({
      title: 'تعديل الاسم', values: { name: data.me.name }, fields: [{ k: 'name', l: 'الاسم', req: true, full: true }],
      onSave: async (v) => { try { await api.patch('/me', v); await reload(); toast('تم الحفظ'); return true; } catch (e) { $('#formErr').textContent = e.message; return false; } },
    });
  },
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
  resetUserPassword(el) {
    const u = team.find((x) => x.id === el.dataset.id);
    confirmClick(el, async () => {
      try { const r = await api.post(`/users/${u.id}/reset-password`, { sendEmail: true }); await loadTeam(); showCredentials(u, r.tempPassword, r.emailed); } catch (e) { toast(e.message); }
    }, 'تأكيد؟ بيخرج من كل الأجهزة');
  },
  toggleUserActive(el) {
    const u = team.find((x) => x.id === el.dataset.id);
    const run = async () => { try { await api.patch(`/users/${u.id}`, { active: !u.active }); await loadTeam(); await reload(); toast(u.active ? 'تم إيقاف الحساب' : 'تم تفعيل الحساب'); } catch (e) { toast(e.message); } };
    if (u.active) confirmClick(el, run, 'تأكيد الإيقاف؟'); else run();
  },
  copyTempPassword() {
    const v = $('#tempPw')?.textContent || '';
    navigator.clipboard?.writeText(v).then(() => toast('تم النسخ'), () => toast('حدد النص وانسخه'));
  },
  templateNew() { templateDialog(null); },
  templateEdit(el) { templateDialog(data.templates.find((t) => t.id === el.dataset.id)); },
  templateDelete(el) {
    confirmClick(el, async () => { try { await api.del(`/templates/${el.dataset.id}`); await reload(); toast('تم حذف القالب'); } catch (e) { toast(e.message); } }, 'تأكيد؟');
  },
});

export const resetTeamCache = () => { team = null; };
