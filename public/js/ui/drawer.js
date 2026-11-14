// Side panel for one contact or deal: details, stage stepper, deals, communication log.
import { $, esc, icon, initials, preserve } from '../lib/dom.js';
import { money, fmtDate, fmtDateTime, ago, toLocalInput } from '../lib/format.js';
import * as api from '../lib/api.js';
import { ui, data, can, contact, deal, userName, lastActivity, dealLastActivity, reload } from '../state.js';
import { LEAD_STATUSES, DEAL_STAGES, ACTIVITY_KINDS, label, stageProbability } from '../shared/constants.js';
import { onClick } from '../actions.js';
import { dueChips, confirmClick } from './modal.js';
import { toast } from './toast.js';
import { contactForm, dealForm, setDealStage, convertContact, updateContactStatus, deleteRecord, toggleTask } from './records.js';
import { openWhatsApp } from './whatsapp.js';
import { leadPill, dealPill } from './pills.js';

let composerKind = 'note';

export function openDrawer(type, id) {
  ui.drawer = { type, id };
  composerKind = 'note';
  $('#overlay').innerHTML = `<div class="scrim" data-act="closeDrawer"></div><aside class="drawer" role="dialog" aria-modal="true"><div id="dHead"></div><div class="d-body" id="dBody"></div></aside>`;
  renderDrawer();
}
export function closeDrawer() {
  ui.drawer = null;
  $('#overlay').innerHTML = '';
  if (/^#(contact|deal)\//.test(location.hash)) history.replaceState(null, '', `#${ui.route}`);
}
export function refreshDrawer() {
  if (!ui.drawer) return;
  const body = $('#dBody');
  if (body) preserve(body, renderDrawer); else renderDrawer();
}

function timeline(items) {
  if (!items.length) return '<div class="empty">لا يوجد نشاط بعد. سجّل أول تواصل من الأعلى.</div>';
  const now = new Date().toISOString();
  return `<div class="tl">${[...items].sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')).map((a) => {
    const taskPill = a.kind === 'task' ? (a.done ? '<span class="pill good">منجزة</span>' : a.dueAt ? `<span class="pill ${a.dueAt < now ? 'bad' : 'warn'}">${fmtDateTime(a.dueAt)}</span>` : '') : '';
    const dealPillHtml = a.dealId && ui.drawer.type === 'contact' && deal(a.dealId) ? `<span class="pill">${esc(deal(a.dealId).title)}</span>` : '';
    const check = a.kind === 'task' ? `<input type="checkbox" class="chk" data-act="toggleTask" data-id="${a.id}" ${a.done ? 'checked' : ''} aria-label="إنجاز المهمة">` : '';
    return `<div class="tl-item"><span class="tl-ic ${a.kind}">${icon(a.kind, 16)}</span><div>
      <div class="tl-meta">${check}<b>${label(ACTIVITY_KINDS, a.kind)}</b><span>${ago(a.createdAt)}</span><span>${esc(userName(a.byId))}</span>${a.ownerId && a.ownerId !== a.byId ? `<span>← ${esc(userName(a.ownerId))}</span>` : ''}${taskPill}${dealPillHtml}</div>
      <div class="tl-bubble ${a.done ? 'done-t' : ''}">${esc(a.text)}</div></div></div>`;
  }).join('')}</div>`;
}

function composer() {
  const placeholder = { task: 'وش المطلوب؟ مثال: إرسال عرض السعر', whatsapp: 'ملخص محادثة الواتساب', call: 'نتيجة الاتصال' }[composerKind] || 'اكتب ملاحظة';
  return `<div class="composer need-edit">
    <div class="chips">${ACTIVITY_KINDS.map((k) => `<button class="chip" data-act="composerKind" data-v="${k.key}" aria-pressed="${composerKind === k.key}">${icon(k.key, 14)}${k.label}</button>`).join('')}</div>
    <textarea id="cText" placeholder="${placeholder}"></textarea>
    ${composerKind === 'task' ? `<div class="due-row"><span class="rs">الموعد</span><input type="datetime-local" id="cDue" value="${toLocalInput(new Date(Date.now() + 3600e3))}">${dueChips('cDue')}</div>` : ''}
    <div class="chips"><span class="grow"></span><button class="btn pri sm" data-act="addActivity">حفظ</button></div>
  </div>`;
}

const deleteButton = () => '<button class="btn sm danger need-delete" data-act="deleteRecord">' + icon('trash', 15) + 'حذف</button>';

export function renderDrawer() {
  if (!ui.drawer) return;
  const H = $('#dHead'), B = $('#dBody');
  if (!H || !B) return;
  return ui.drawer.type === 'contact' ? renderContact(H, B) : renderDeal(H, B);
}

function renderContact(H, B) {
  const c = contact(ui.drawer.id);
  if (!c) { closeDrawer(); return; }
  const isLead = c.type !== 'customer';
  const ci = LEAD_STATUSES.findIndex((s) => s.key === c.status);
  const deals = data.deals.filter((d) => d.contactId === c.id);
  H.innerHTML = `<div class="d-head">
    <div class="d-title"><span class="av" style="width:42px;height:42px;font-size:15px">${esc(initials(c.name))}</span><div style="min-width:0"><h2>${esc(c.name)}</h2><div class="rs">${esc([c.company, c.city].filter(Boolean).join(' · ') || (isLead ? 'ليد' : 'عميل'))}</div></div><button class="iconbtn x" data-act="closeDrawer" aria-label="إغلاق">${icon('close')}</button></div>
    <div class="toolbar">
      ${c.phone ? `<button class="btn sm wa need-wa" data-act="drawerWhatsApp">${icon('whatsapp', 15)}إرسال واتساب</button><button class="btn sm" data-act="copyPhone" data-v="${esc(c.phone)}">${icon('call', 15)}نسخ الرقم</button>` : ''}
      ${isLead ? '<button class="btn sm pri need-edit" data-act="convertContact">تحويل إلى عميل</button>' : ''}
      <button class="btn sm need-edit" data-act="newDealForContact">صفقة جديدة</button>
      <span class="grow"></span>
      <button class="iconbtn need-edit" data-act="editContact" aria-label="تعديل">${icon('edit')}</button>${deleteButton()}
    </div>
    ${isLead
      ? `<div class="steps">${LEAD_STATUSES.map((s, i) => `<button data-act="leadStatus" data-v="${s.key}" class="${s.key === c.status ? `cur${s.key === 'unqualified' ? ' lost' : ''}` : (i < ci && c.status !== 'unqualified' && s.key !== 'unqualified' ? 'done' : '')}">${s.label}</button>`).join('')}</div>`
      : `<div><span class="pill good">عميل منذ ${fmtDate(c.convertedAt || c.createdAt)}</span></div>`}
  </div>`;
  B.innerHTML = `<dl class="info">
      <div><dt>الجوال</dt><dd class="num" dir="ltr" style="text-align:right">${esc(c.phone || '—')}</dd></div><div><dt>البريد</dt><dd>${esc(c.email || '—')}</dd></div>
      <div><dt>المصدر</dt><dd>${esc(c.source || '—')}</dd></div><div><dt>المسؤول</dt><dd>${esc(userName(c.ownerId) || '—')}</dd></div>
      <div><dt>تاريخ الإضافة</dt><dd>${fmtDateTime(c.createdAt)}</dd></div><div><dt>آخر نشاط</dt><dd>${ago(lastActivity(c.id))}</dd></div>
      ${c.notes ? `<div style="grid-column:1/-1"><dt>ملاحظات</dt><dd style="white-space:pre-wrap">${esc(c.notes)}</dd></div>` : ''}
    </dl>
    <div class="sec-h"><h3>الصفقات <span class="rs num">(${deals.length})</span></h3></div>
    <div class="panel"><div class="panel-b list" style="padding-block:4px">${deals.map((d) => `<div class="row" data-act="openRecord" data-type="deal" data-id="${d.id}"><div class="grow"><div class="rt">${esc(d.title)}</div><div class="rs num">${money(d.amount)} · ${fmtDate(d.closeDate)}</div></div>${dealPill(d)}</div>`).join('') || '<div class="empty">لا توجد صفقات</div>'}</div></div>
    <div class="sec-h"><h3>سجل التواصل</h3></div>${composer()}${timeline(data.activities.filter((a) => a.contactId === c.id))}`;
}

function renderDeal(H, B) {
  const d = deal(ui.drawer.id);
  if (!d) { closeDrawer(); return; }
  const c = contact(d.contactId);
  const ci = DEAL_STAGES.findIndex((s) => s.key === d.stage);
  H.innerHTML = `<div class="d-head">
    <div class="d-title"><span class="av" style="width:42px;height:42px">${icon('deals', 18)}</span><div style="min-width:0"><h2>${esc(d.title)}</h2><div class="rs num">${money(d.amount)} · ${dealPill(d)}</div></div><button class="iconbtn x" data-act="closeDrawer" aria-label="إغلاق">${icon('close')}</button></div>
    <div class="toolbar">
      ${c ? `<button class="btn sm" data-act="openRecord" data-type="contact" data-id="${c.id}">${esc(c.name)}</button>` : ''}
      ${c?.phone ? `<button class="btn sm wa need-wa" data-act="drawerWhatsApp">${icon('whatsapp', 15)}إرسال واتساب</button>` : ''}
      <span class="grow"></span>
      <button class="iconbtn need-edit" data-act="editDeal" aria-label="تعديل">${icon('edit')}</button>${deleteButton()}
    </div>
    <div class="steps">${DEAL_STAGES.map((s, i) => `<button data-act="dealStage" data-v="${s.key}" class="${s.key === d.stage ? `cur${s.key === 'lost' ? ' lost' : ''}` : (i < ci && d.stage !== 'lost' && s.key !== 'lost' ? 'done' : '')}">${s.label}</button>`).join('')}</div>
  </div>`;
  B.innerHTML = `<dl class="info">
      <div><dt>القيمة</dt><dd class="num">${money(d.amount)}</dd></div><div><dt>الاحتمالية</dt><dd class="num">${stageProbability(d.stage)}%</dd></div>
      <div><dt>تاريخ الإغلاق المتوقع</dt><dd>${fmtDate(d.closeDate)}</dd></div><div><dt>المسؤول</dt><dd>${esc(userName(d.ownerId) || '—')}</dd></div>
      <div><dt>تاريخ الإنشاء</dt><dd>${fmtDateTime(d.createdAt)}</dd></div><div><dt>${d.closedAt ? 'تاريخ الإغلاق' : 'آخر نشاط'}</dt><dd>${d.closedAt ? fmtDateTime(d.closedAt) : ago(dealLastActivity(d))}</dd></div>
      ${d.stage === 'lost' ? `<div><dt>سبب الخسارة</dt><dd>${esc(d.lossReason || '—')}</dd></div>` : ''}
      ${d.notes ? `<div style="grid-column:1/-1"><dt>ملاحظات</dt><dd style="white-space:pre-wrap">${esc(d.notes)}</dd></div>` : ''}
    </dl>
    <div class="sec-h"><h3>سجل التواصل</h3></div>${composer()}${timeline(data.activities.filter((a) => a.dealId === d.id))}`;
}

const current = () => (ui.drawer?.type === 'contact' ? contact(ui.drawer.id) : deal(ui.drawer?.id));

onClick({
  closeDrawer,
  openRecord(el, e) { e.preventDefault(); openDrawer(el.dataset.type, el.dataset.id); },
  composerKind(el) { composerKind = el.dataset.v; refreshDrawer(); },
  async addActivity() {
    const t = $('#cText');
    const text = t.value.trim();
    if (!text) { t.focus(); return; }
    const rec = current();
    const body = { kind: composerKind, text, ...(ui.drawer.type === 'contact' ? { contactId: rec.id } : { dealId: rec.id }) };
    if (composerKind === 'task') {
      const due = $('#cDue')?.value;
      body.dueAt = due ? new Date(due).toISOString() : null;
      if (can('assign') && rec.ownerId) body.ownerId = rec.ownerId;
    }
    try {
      await api.post('/activities', body);
      t.value = '';
      await reload();
      toast('تم التسجيل');
    } catch (e) { toast(e.message); }
  },
  toggleTask(el) { const a = data.activities.find((x) => x.id === el.dataset.id); if (a) toggleTask(a); },
  leadStatus(el) { updateContactStatus(current(), el.dataset.v); },
  dealStage(el) { setDealStage(current(), el.dataset.v); },
  convertContact() { convertContact(current()); },
  newDealForContact() { const c = current(); dealForm(null, { contactId: c.id, ownerId: c.ownerId }); },
  editContact() { contactForm(current()); },
  editDeal() { dealForm(current()); },
  drawerWhatsApp() {
    if (ui.drawer.type === 'contact') openWhatsApp(current());
    else { const d = current(); openWhatsApp(contact(d.contactId), d); }
  },
  copyPhone(el) {
    const v = el.dataset.v;
    navigator.clipboard?.writeText(v).then(() => toast('تم نسخ الرقم'), () => toast(v)) ?? toast(v);
  },
  deleteRecord(el) {
    const { type, id } = ui.drawer;
    confirmClick(el, async () => {
      closeDrawer();
      await deleteRecord(type === 'contact' ? 'contacts' : 'deals', id);
    }, 'تأكيد الحذف؟ اضغط مرة ثانية');
  },
});

window.addEventListener('open-record', (e) => openDrawer(e.detail.type, e.detail.id));
