// Create/edit forms and record actions shared by every view and the drawer.
import * as api from '../lib/api.js';
import { data, can, contact, deal, activeUsers, reload } from '../state.js';
import { SOURCES, LEAD_STATUSES, DEAL_STAGES, LOSS_REASONS, CITIES } from '../shared/constants.js';
import { openForm } from './modal.js';
import { toast, run } from './toast.js';

const contactOptions = () => [...data.contacts]
  .sort((a, b) => String(a.name).localeCompare(String(b.name), 'ar'))
  .map((c) => [c.id, c.name + (c.company ? ` — ${c.company}` : '')]);

/** "Assigned to" is only offered to users allowed to assign; others always own what they create. */
function ownerField(current) {
  if (!can('assign')) return [];
  const users = activeUsers();
  const opts = users.map((u) => [u.id, u.name]);
  if (current && !users.some((u) => u.id === current)) opts.push([current, 'موظف غير نشط']);
  return [{ k: 'ownerId', l: 'المسؤول', type: 'select', options: opts, blank: 'بدون مسؤول' }];
}

async function save(fn, ok) {
  try {
    const r = await fn();
    await reload();
    toast(ok);
    return r;
  } catch (e) {
    const err = document.getElementById('formErr');
    if (err) err.textContent = e.message; else toast(e.message);
    return false;
  }
}

export function contactForm(c, { onCreated } = {}) {
  const isNew = !c;
  openForm({
    title: isNew ? 'ليد جديد' : 'تعديل البيانات',
    values: c || { status: 'new', ownerId: data.me.id },
    fields: [
      { k: 'name', l: 'الاسم', req: true }, { k: 'company', l: 'الشركة / الجهة' },
      { k: 'phone', l: 'الجوال', type: 'tel' }, { k: 'email', l: 'البريد', type: 'email' },
      { k: 'city', l: 'المدينة', list: CITIES }, { k: 'source', l: 'المصدر', type: 'select', options: SOURCES.map((s) => [s, s]), blank: 'اختر المصدر' },
      ...(isNew || c.type !== 'customer' ? [{ k: 'status', l: 'الحالة', type: 'select', options: LEAD_STATUSES.map((s) => [s.key, s.label]) }] : []),
      ...ownerField(c?.ownerId),
      { k: 'notes', l: 'ملاحظات', type: 'textarea', full: true },
    ],
    onSave: async (v) => {
      if (!can('assign')) delete v.ownerId;
      else if (v.ownerId === '') v.ownerId = null;
      const r = await save(() => (isNew ? api.post('/contacts', v) : api.patch(`/contacts/${c.id}`, v)), isNew ? `تمت إضافة ${v.name}` : 'تم الحفظ');
      if (r && isNew) onCreated?.(r);
      return r ? true : false;
    },
  });
}

export function dealForm(d, prefill = {}, { onCreated } = {}) {
  const isNew = !d;
  if (!data.contacts.length) { toast('أضف ليد أو عميل أولاً ثم أنشئ الصفقة'); return; }
  openForm({
    title: isNew ? 'صفقة جديدة' : 'تعديل الصفقة',
    values: d || { stage: 'qualification', ownerId: data.me.id, ...prefill },
    fields: [
      { k: 'title', l: 'اسم الصفقة', req: true, full: true },
      { k: 'contactId', l: 'العميل', type: 'select', options: contactOptions(), req: true, blank: 'اختر العميل' },
      { k: 'amount', l: 'القيمة (ر.س)', type: 'number' },
      { k: 'stage', l: 'المرحلة', type: 'select', options: DEAL_STAGES.map((s) => [s.key, s.label]) },
      { k: 'closeDate', l: 'تاريخ الإغلاق المتوقع', type: 'date' },
      ...ownerField(d?.ownerId),
      { k: 'lossReason', l: 'سبب الخسارة (إن خسرت)', type: 'select', options: LOSS_REASONS.map((s) => [s, s]), blank: '—' },
      { k: 'notes', l: 'ملاحظات', type: 'textarea', full: true },
    ],
    onSave: async (v) => {
      if (!can('assign')) delete v.ownerId;
      else if (v.ownerId === '') v.ownerId = null;
      if (!v.closeDate) v.closeDate = null;
      const r = await save(() => (isNew ? api.post('/deals', v) : api.patch(`/deals/${d.id}`, v)), isNew ? 'تمت إضافة الصفقة' : 'تم الحفظ');
      if (r && isNew) onCreated?.(r);
      return r ? true : false;
    },
  });
}

export function taskForm(prefill = {}, existing = null) {
  openForm({
    title: existing ? 'تعديل المهمة' : 'مهمة جديدة',
    values: existing || { ownerId: data.me.id, ...prefill },
    fields: [
      { k: 'text', l: 'المهمة', req: true, full: true },
      { k: 'dueAt', l: 'الموعد', type: 'datetime', hint: 'يوصلك تذكير قبل الموعد بساعة' },
      ...(existing ? [] : [{ k: 'contactId', l: 'مرتبطة بعميل', type: 'select', options: contactOptions(), blank: 'بدون' }]),
      ...ownerField(existing?.ownerId),
    ],
    onSave: async (v) => {
      if (!can('assign')) delete v.ownerId;
      else if (v.ownerId === '') v.ownerId = null;
      if (v.contactId === '') v.contactId = null;
      const r = existing
        ? await save(() => api.patch(`/activities/${existing.id}`, v), 'تم الحفظ')
        : await save(() => api.post('/activities', { kind: 'task', ...v }), 'تمت إضافة المهمة');
      return r ? true : false;
    },
  });
}

export async function setDealStage(d, stage) {
  if (d.stage === stage) return;
  const ok = await run(() => api.patch(`/deals/${d.id}`, { stage }), { reload, ok: stage === 'won' ? 'مبروك! تم إغلاق الصفقة بنجاح' : 'تم تحديث المرحلة' });
  if (ok && stage === 'lost' && !d.lossReason) dealForm(deal(d.id));
}

export async function convertContact(c) {
  const ok = await run(() => api.post(`/contacts/${c.id}/convert`), { reload, ok: `تم تحويل ${c.name} إلى عميل` });
  if (ok) dealForm(null, { contactId: c.id, ownerId: c.ownerId, title: `${c.company || c.name} — ` });
}

export const updateContactStatus = (c, status) => run(() => api.patch(`/contacts/${c.id}`, { status }), { reload });
export const toggleTask = (a) => run(() => api.patch(`/activities/${a.id}`, { done: !a.done }), { reload });
export const deleteRecord = (type, id) => run(() => api.del(`/${type}/${id}`), { reload, ok: 'تم الحذف' });
export { contact };
