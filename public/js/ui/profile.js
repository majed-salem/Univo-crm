// The employee's own profile: photo (the employee can change it), name / email / job title
// (read-only; changes go to a manager as a request), workspace switch and sign out.
// Opens from the photo at the bottom of the side menu, or the photo in the top bar on phones and tablets.
import { $, esc, icon } from '../lib/dom.js';
import * as api from '../lib/api.js';
import { data, ui, avatar, reload, rerender } from '../state.js';
import { ROLES, label } from '../shared/constants.js';
import { onClick, onAnyClick } from '../actions.js';
import { openForm } from './modal.js';
import { toast } from './toast.js';

let open = false;
export const profileIsOpen = () => open;

export function profileButton(where) {
  return `<button class="me-btn at-${where}" data-act="profileToggle" aria-haspopup="dialog" aria-expanded="${open}" aria-label="ملفي">${avatar(data.me, where === 'top' ? 32 : 36)}${where === 'rail' ? `<span class="me-txt"><span class="rt">${esc(data.me.name)}</span><span class="rs">${esc(data.me.jobTitle || label(ROLES, data.me.role))}</span></span>` : ''}</button>`;
}

export function profilePanel() {
  if (!open) return '';
  const me = data.me;
  const ws = data.workspaces.length > 1
    ? `<div class="pf-ws"><div class="pk-h" style="padding:0 0 4px">مساحة العمل</div>${data.workspaces.map((w) => `<button class="chip" data-act="switchWorkspace" data-id="${esc(w.id)}" aria-pressed="${w.id === data.workspace.id}">${esc(w.name)}</button>`).join('')}</div>`
    : `<div class="rs">مساحة العمل: ${esc(data.workspace?.name || '')}</div>`;
  return `<div class="pf-scrim" data-act="profileClose"></div><div class="pf" role="dialog" aria-label="ملفي">
    <div class="pf-photo">${avatar(me, 84)}
      <label class="btn sm pf-change">${icon('edit', 14)}تغيير الصورة<input type="file" id="avatarFile" accept="image/*" hidden></label>
      ${me.avatarVersion ? '<button class="btn sm" data-act="removeAvatar">إزالة الصورة</button>' : ''}
    </div>
    <dl class="pf-info">
      <div><dt>الاسم</dt><dd>${esc(me.name)}</dd></div>
      <div><dt>المسمى الوظيفي</dt><dd>${esc(me.jobTitle || '—')}</dd></div>
      <div><dt>البريد الإلكتروني</dt><dd dir="ltr" style="text-align:right">${esc(me.email)}</dd></div>
      <div><dt>الدور في المنصة</dt><dd>${label(ROLES, me.role)}</dd></div>
    </dl>
    <div class="rs" style="white-space:normal">الاسم والبريد والمسمى يعدّلها المدير. تبي تغيّر شي؟ أرسل طلب ويوصله إشعار.</div>
    ${ws}
    <div class="pf-actions">
      <button class="btn" data-act="requestChange">${icon('edit', 15)}طلب تعديل بياناتي</button>
      <a class="btn" href="#settings" data-act="profileClose">${icon('settings', 15)}${api.hasPasswords() ? 'الإعدادات وكلمة المرور' : 'الإعدادات'}</a>
      <button class="btn danger" data-act="logout">${icon('logout', 15)}تسجيل الخروج</button>
    </div>
  </div>`;
}

/** Reads an image file, crops it square and resizes it to 256px JPEG in the browser. */
function resizeImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const size = 256;
      const side = Math.min(img.width, img.height);
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = size;
      canvas.getContext('2d').drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, size, size);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL('image/jpeg', 0.85));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('ما قدرنا نقرأ الصورة. جرّب صورة JPG أو PNG')); };
    img.src = url;
  });
}

document.addEventListener('change', async (e) => {
  if (e.target.id !== 'avatarFile' || !e.target.files?.[0]) return;
  try {
    const image = await resizeImage(e.target.files[0]);
    await api.put('/me/avatar', { image });
    await reload();
    toast('تم تحديث صورتك');
  } catch (err) { toast(err.message); }
});

onAnyClick((e) => {
  if (open && !e.target.closest('.pf') && !e.target.closest('.me-btn')) { open = false; rerender(); }
});

export function requestChangeDialog() {
  openForm({
    title: 'طلب تعديل بياناتي', submit: 'إرسال الطلب',
    note: 'يوصل الطلب للمدير كإشعار، وبيوصلك الرد هنا.',
    values: { field: 'jobTitle' },
    fields: [
      { k: 'field', l: 'وش تبي تعدّل؟', type: 'select', options: [['name', 'الاسم'], ['email', 'البريد الإلكتروني'], ['jobTitle', 'المسمى الوظيفي'], ['other', 'شي ثاني']], full: true },
      { k: 'value', l: 'القيمة الجديدة', full: true },
      { k: 'note', l: 'ملاحظة للمدير', type: 'textarea', full: true },
    ],
    onSave: async (v) => {
      try { await api.post('/me/change-requests', v); toast('تم إرسال الطلب للمدير'); return true; } catch (e) { $('#formErr').textContent = e.message; return false; }
    },
  });
}

onClick({
  profileToggle() { open = !open; rerender(); },
  profileClose() { open = false; rerender(); },
  requestChange() { open = false; rerender(); requestChangeDialog(); },
  async removeAvatar() {
    try { await api.put('/me/avatar', { image: null }); await reload(); toast('تمت إزالة الصورة'); } catch (e) { toast(e.message); }
  },
  async switchWorkspace(el) {
    if (el.dataset.id === data.workspace?.id) return;
    api.setWorkspaceId(el.dataset.id);
    open = false;
    ui.drawer = null;
    document.getElementById('overlay').innerHTML = '';
    try { await reload(); toast(`انتقلت إلى ${data.workspace.name}`); } catch (e) { toast(e.message); }
  },
});
