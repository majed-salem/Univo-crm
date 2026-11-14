// Create/edit forms and record actions shared by every view and the drawer.
import * as api from '../lib/api.js';
import { data, can, deal, activeUsers, reload } from '../state.js';
import { CITIES } from '../shared/constants.js';
import { stages, statuses, sources, lossReasons } from '../labels.js';
import { openForm } from './modal.js';
import { toast, run } from './toast.js';

export const contactOptions = () => [...data.contacts]
  .sort((a, b) => String(a.name).localeCompare(String(b.name), 'ar'))
  .map((c) => [c.id, `${c.name}${c.company ? ` — ${c.company}` : ''}${c.phone ? ` · ${c.phone}` : ''}`]);

/** "Assigned to" is only offered to users allowed to assign; others always own what they create. */
function ownerField(current) {
  if (!can('assign')) return [];
  const users = activeUsers();
  const opts = users.map((u) => [u.id, u.jobTitle ? `${u.name} · ${u.jobTitle}` : u.name]);
  if (current && !users.some((u) => u.id === current)) opts.push([current, 'موظف غير نشط']);
  return [{ k: 'ownerId', l: 'المسؤول', type: 'combo', options: opts, blank: 'بدون مسؤول' }];
}
function normalizeOwner(v) {
  if (!can('assign')) delete v.ownerId;
  else if (v.ownerId === '') v.ownerId = null;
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
      { k: 'city', l: 'المدينة', list: CITIES },
      { k: 'source', l: 'المصدر', type: 'combo', options: sources().map((s) => [s, s]), blank: 'اختر المصدر' },
      ...(isNew || c.type !== 'customer' ? [{ k: 'status', l: 'الحالة', type: 'select', options: statuses().map((s) => [s.key, s.label]) }] : []),
      ...ownerField(c?.ownerId),
      { k: 'notes', l: 'ملاحظات', type: 'textarea', full: true },
    ],
    onSave: async (v) => {
      normalizeOwner(v);
      const r = await save(() => (isNew ? api.post('/contacts', v) : api.patch(`/contacts/${c.id}`, v)), isNew ? `تمت إضافة ${v.name}` : 'تم الحفظ');
      if (r && isNew) onCreated?.(r);
      return !!r;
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
      { k: 'contactId', l: 'العميل', type: 'combo', options: contactOptions(), req: true, blank: 'اختر العميل', full: true },
      { k: 'amount', l: 'القيمة (ر.س)', type: 'number' },
      { k: 'stage', l: 'المرحلة', type: 'select', options: stages().map((s) => [s.key, s.label]) },
      { k: 'closeDate', l: 'تاريخ الإغلاق المتوقع', type: 'date' },
      { k: 'probability', l: 'الاحتمالية % (اتركها فاضية لتتبع المرحلة)', type: 'number' },
      ...ownerField(d?.ownerId),
      { k: 'lossReason', l: 'سبب الخسارة (إن خسرت)', type: 'select', options: lossReasons().map((s) => [s, s]), blank: '—' },
      { k: 'notes', l: 'ملاحظات', type: 'textarea', full: true },
    ],
    onSave: async (v) => {
      normalizeOwner(v);
      if (!v.closeDate) v.closeDate = null;
      const raw = document.getElementById('ff_probability')?.value.trim();
      v.probability = raw === '' || raw === undefined ? null : Number(raw);
      const r = await save(() => (isNew ? api.post('/deals', v) : api.patch(`/deals/${d.id}`, v)), isNew ? 'تمت إضافة الصفقة' : 'تم الحفظ');
      if (r && isNew) onCreated?.(r);
      return !!r;
    },
  });
}

export function taskForm(prefill = {}, existing = null) {
  openForm({
    title: existing ? 'تعديل المهمة' : 'مهمة جديدة',
    values: existing || { ownerId: data.me.id, dueAt: new Date(Date.now() + 3600e3).toISOString(), ...prefill },
    fields: [
      { k: 'text', l: 'المهمة', req: true, full: true },
      { k: 'dueAt', l: 'التاريخ والوقت', type: 'datetime', req: true, hint: 'يوصلك تذكير قبل الموعد بساعة' },
      ...(existing ? [] : [{ k: 'contactId', l: 'مرتبطة بعميل', type: 'combo', options: contactOptions(), blank: 'بدون', full: true }]),
      ...ownerField(existing?.ownerId),
    ],
    onSave: async (v) => {
      normalizeOwner(v);
      if (v.contactId === '') v.contactId = null;
      const r = existing
        ? await save(() => api.patch(`/activities/${existing.id}`, v), 'تم الحفظ')
        : await save(() => api.post('/activities', { kind: 'task', ...v }), 'تمت إضافة المهمة');
      return !!r;
    },
  });
}

export async function setDealStage(d, stage) {
  if (d.stage === stage) return;
  const ok = await run(() => api.patch(`/deals/${d.id}`, { stage }), { reload, ok: stage === 'won' ? 'مبروك! الصفقة مكسوبة' : 'تم تحديث المرحلة' });
  if (ok && stage === 'lost' && !d.lossReason) dealForm(deal(d.id));
}

export async function convertContact(c) {
  const ok = await run(() => api.post(`/contacts/${c.id}/convert`), { reload, ok: `تم تحويل ${c.name} إلى عميل` });
  if (ok) dealForm(null, { contactId: c.id, ownerId: c.ownerId, title: `${c.company || c.name} — ` });
}

export const updateContactStatus = (c, status) => run(() => api.patch(`/contacts/${c.id}`, { status }), { reload });
export const toggleTask = (a) => run(() => api.patch(`/activities/${a.id}`, { done: !a.done }), { reload });
export const deleteRecord = (type, id) => run(() => api.del(`/${type}/${id}`), { reload, ok: 'تم الحذف' });
/** Saves one field straight from the record panel (inline edit). */
export const patchField = (type, id, field, value) => run(() => api.patch(`/${type}/${id}`, { [field]: value }), { reload, ok: 'تم الحفظ' });
