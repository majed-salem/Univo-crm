// Side panel for one contact or deal: details (editable in place), stage stepper, deals and the communication log.
// It can be expanded to full screen; the choice is remembered on this device.
import { $, esc, icon, initials, preserve } from '../lib/dom.js';
import { money, fmtDate, fmtDateTime, ago, toLocalInput } from '../lib/format.js';
import * as api from '../lib/api.js';
import { ui, data, can, contact, deal, userName, activeUsers, lastActivity, dealLastActivity, reload } from '../state.js';
import { LEAD_STATUSES, DEAL_STAGES, ACTIVITY_KINDS, label, dealProbability, stageProbability } from '../shared/constants.js';
import { stageLabel, statusLabel, sources } from '../labels.js';
import { onClick } from '../actions.js';
import { dueChips, confirmClick } from './modal.js';
import { toast } from './toast.js';
import { contactForm, dealForm, setDealStage, convertContact, updateContactStatus, deleteRecord, toggleTask, patchField } from './records.js';
import { openWhatsApp } from './whatsapp.js';
import { dealPill } from './pills.js';

let composerKind = 'note';
let editing = null; // field being edited in place; panel refreshes wait until it is saved or cancelled
const FULL_KEY = 'amali-drawer-full';
const isFull = () => { try { return localStorage.getItem(FULL_KEY) === '1'; } catch { return false; } };

export function openDrawer(type, id) {
  ui.drawer = { type, id };
  composerKind = 'note';
  editing = null;
  $('#overlay').innerHTML = `<div class="scrim" data-act="closeDrawer"></div><aside class="drawer ${isFull() ? 'full' : ''}" role="dialog" aria-modal="true"><div id="dHead"></div><div class="d-body" id="dBody"></div></aside>`;
  renderDrawer();
}
export function closeDrawer() {
  ui.drawer = null;
  editing = null;
  $('#overlay').innerHTML = '';
  if (/^#(contact|deal)\//.test(location.hash)) history.replaceState(null, '', `#${ui.route}`);
}
export function refreshDrawer() {
  if (!ui.drawer || editing) return;
  const body = $('#dBody');
  if (body) preserve(body, renderDrawer); else renderDrawer();
}

// ---------- inline editing ----------
/** A detail value that turns into an input on click (for users allowed to edit). */
function field(label, display, { type, id, name, kind, value }) {
  const attrs = `data-act="inlineEdit" data-rtype="${type}" data-id="${id}" data-field="${name}" data-kind="${kind}" data-value="${esc(value ?? '')}" tabindex="0" role="button" aria-label="تعديل ${esc(label)}"`;
  return `<div><dt>${esc(label)}</dt><dd class="ie" ${attrs}><span class="ie-v">${display}</span><span class="ie-pen need-edit">${icon('edit', 13)}</span></dd></div>`;
}

function editorHtml(kind, value) {
  const v = esc(value);
  switch (kind) {
    case 'number': return `<input id="ieInput" type="number" min="0" step="any" inputmode="decimal" value="${v}">`;
    case 'percent': return `<input id="ieInput" type="number" min="0" max="100" step="1" inputmode="numeric" value="${v}" placeholder="حسب المرحلة">`;
    case 'date': return `<input id="ieInput" type="date" value="${v}">`;
    case 'datetime': return `<input id="ieInput" type="datetime-local" value="${value ? toLocalInput(new Date(value)) : ''}">`;
    case 'owner': return `<select id="ieInput"><option value="">بدون مسؤول</option>${activeUsers().map((u) => `<option value="${esc(u.id)}" ${u.id === value ? 'selected' : ''}>${esc(u.name)}</option>`).join('')}</select>`;
    case 'source': return `<select id="ieInput"><option value="">—</option>${sources().map((s) => `<option ${s === value ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select>`;
    default: return `<input id="ieInput" type="${kind === 'tel' || kind === 'email' ? kind : 'text'}" value="${v}" ${kind === 'tel' || kind === 'email' ? 'dir="ltr"' : ''}>`;
  }
}

function startEdit(dd) {
  if (!can('edit') || editing) return;
  if (dd.dataset.kind === 'owner' && !can('assign')) { toast('ما عندك صلاحية تغيير المسؤول'); return; }
  editing = { ...dd.dataset };
  dd.classList.add('editing');
  dd.innerHTML = `<div class="ie-edit">${editorHtml(dd.dataset.kind, dd.dataset.value)}<button class="iconbtn ok" data-act="ieSave" aria-label="حفظ">✓</button><button class="iconbtn" data-act="ieCancel" aria-label="إلغاء">${icon('close', 14)}</button></div>`;
  const input = $('#ieInput');
  input.focus();
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); saveEdit(); }
    if (e.key === 'Escape') { e.stopImmediatePropagation(); cancelEdit(); }
  });
}
async function saveEdit() {
  if (!editing) return;
  const { rtype, id, field: name, kind } = editing;
  let v = $('#ieInput').value.trim();
  if (kind === 'number') v = v === '' ? 0 : Number(v);
  else if (kind === 'percent') v = v === '' ? null : Number(v);
  else if (kind === 'datetime') { if (!v) { toast('حدد التاريخ والوقت'); return; } v = new Date(v).toISOString(); }
  else if (kind === 'date' || kind === 'owner') v = v || null;
  else if (name === 'name' && !v) { toast('الاسم مطلوب'); return; }
  editing = null;
  await patchField(rtype, id, name, v);
  refreshDrawer();
}
function cancelEdit() { editing = null; refreshDrawer(); }

// ---------- sections ----------
function timeline(items) {
  if (!items.length) return '<div class="empty">لا يوجد نشاط بعد. سجّل أول تواصل من الأعلى.</div>';
  const now = new Date().toISOString();
  return `<div class="tl">${[...items].sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')).map((a) => {
    const taskPill = a.kind === 'task' ? (a.done ? '<span class="pill good">منجزة</span>' : a.dueAt ? `<span class="pill ${a.dueAt < now ? 'bad' : 'warn'}">${fmtDateTime(a.dueAt)}</span>` : '') : '';
    const dealTag = a.dealId && ui.drawer.type === 'contact' && deal(a.dealId) ? `<span class="pill">${esc(deal(a.dealId).title)}</span>` : '';
    const check = a.kind === 'task' ? `<input type="checkbox" class="chk" data-act="toggleTask" data-id="${a.id}" ${a.done ? 'checked' : ''} aria-label="إنجاز المهمة">` : '';
    return `<div class="tl-item"><span class="tl-ic ${a.kind}">${icon(a.kind, 16)}</span><div>
      <div class="tl-meta">${check}<b>${label(ACTIVITY_KINDS, a.kind)}</b><span>${fmtDateTime(a.createdAt)}</span><span>${esc(userName(a.byId))}</span>${a.ownerId && a.ownerId !== a.byId ? `<span>← ${esc(userName(a.ownerId))}</span>` : ''}${taskPill}${dealTag}</div>
      <div class="tl-bubble ${a.done ? 'done-t' : ''}">${esc(a.text)}</div></div></div>`;
  }).join('')}</div>`;
}

function composer() {
  const placeholder = { task: 'وش المطلوب؟ مثال: إرسال عرض السعر', whatsapp: 'ملخص محادثة الواتساب', call: 'نتيجة الاتصال' }[composerKind] || 'اكتب ملاحظة';
  return `<div class="composer need-edit">
    <div class="chips">${ACTIVITY_KINDS.map((k) => `<button class="chip" data-act="composerKind" data-v="${k.key}" aria-pressed="${composerKind === k.key}">${icon(k.key, 14)}${k.label}</button>`).join('')}</div>
    <textarea id="cText" placeholder="${placeholder}"></textarea>
    ${composerKind === 'task' ? `<div class="due-row"><span class="rs">التاريخ والوقت *</span><input type="datetime-local" id="cDue" value="${toLocalInput(new Date(Date.now() + 3600e3))}">${dueChips('cDue')}</div>` : ''}
    <div class="chips"><span class="grow"></span><button class="btn pri sm" data-act="addActivity">حفظ</button></div>
  </div>`;
}

const headTools = () => `<button class="iconbtn" data-act="toggleFull" aria-label="${isFull() ? 'تصغير' : 'تكبير'}" title="${isFull() ? 'تصغير' : 'تكبير لكامل الشاشة'}">${isFull() ? '⤡' : '⤢'}</button><button class="iconbtn" data-act="closeDrawer" aria-label="إغلاق">${icon('close')}</button>`;
const deleteButton = () => `<button class="btn sm danger need-delete" data-act="deleteRecord">${icon('trash', 15)}حذف</button>`;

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
  const f = (lbl, display, name, kind, value) => field(lbl, display, { type: 'contacts', id: c.id, name, kind, value });
  H.innerHTML = `<div class="d-head">
    <div class="d-title"><span class="av" style="width:42px;height:42px;font-size:15px">${esc(initials(c.name))}</span><div style="min-width:0"><h2>${esc(c.name)}</h2><div class="rs">${isLead ? 'ليد' : 'عميل'}${c.company ? ` · ${esc(c.company)}` : ''}</div></div><span class="x"></span>${headTools()}</div>
    <div class="toolbar">
      ${c.phone ? `<button class="btn sm wa need-wa" data-act="drawerWhatsApp">${icon('whatsapp', 15)}إرسال واتساب</button><button class="btn sm" data-act="copyPhone" data-v="${esc(c.phone)}">${icon('call', 15)}نسخ الرقم</button>` : ''}
      ${isLead ? '<button class="btn sm pri need-edit" data-act="convertContact">تحويل إلى عميل</button>' : ''}
      <button class="btn sm need-edit" data-act="newDealForContact">صفقة جديدة</button>
      <span class="grow"></span>
      <button class="iconbtn need-edit" data-act="editContact" aria-label="تعديل الكل">${icon('edit')}</button>${deleteButton()}
    </div>
    ${isLead
      ? `<div class="steps">${LEAD_STATUSES.map((s, i) => `<button data-act="leadStatus" data-v="${s.key}" class="${s.key === c.status ? `cur${s.key === 'unqualified' ? ' lost' : ''}` : (i < ci && c.status !== 'unqualified' && s.key !== 'unqualified' ? 'done' : '')}">${esc(statusLabel(s.key))}</button>`).join('')}</div>`
      : `<div><span class="pill good">عميل منذ ${fmtDate(c.convertedAt || c.createdAt)}</span></div>`}
  </div>`;
  B.innerHTML = `<div class="d-main">
      <dl class="info">
        ${f('الاسم', esc(c.name), 'name', 'text', c.name)}${f('الشركة', esc(c.company || '—'), 'company', 'text', c.company)}
        ${f('الجوال', `<span dir="ltr" class="num">${esc(c.phone || '—')}</span>`, 'phone', 'tel', c.phone)}${f('البريد', esc(c.email || '—'), 'email', 'email', c.email)}
        ${f('المدينة', esc(c.city || '—'), 'city', 'text', c.city)}${f('المصدر', esc(c.source || '—'), 'source', 'source', c.source)}
        ${f('المسؤول', esc(userName(c.ownerId) || '—'), 'ownerId', 'owner', c.ownerId)}${f('تاريخ الإضافة', fmtDateTime(c.createdAt), 'createdAt', 'datetime', c.createdAt)}
        <div><dt>آخر نشاط</dt><dd>${ago(lastActivity(c.id))}</dd></div>
        ${c.notes ? `<div style="grid-column:1/-1"><dt>ملاحظات</dt><dd style="white-space:pre-wrap">${esc(c.notes)}</dd></div>` : ''}
      </dl>
      <div class="sec-h"><h3>الصفقات <span class="rs num">(${deals.length})</span></h3></div>
      <div class="panel"><div class="panel-b list" style="padding-block:4px">${deals.map((d) => `<div class="row" data-act="openRecord" data-type="deal" data-id="${d.id}"><div class="grow"><div class="rt">${esc(d.title)}</div><div class="rs num">${money(d.amount)} · ${fmtDate(d.closeDate)}</div></div>${dealPill(d)}</div>`).join('') || '<div class="empty">لا توجد صفقات</div>'}</div></div>
    </div>
    <div class="d-side"><div class="sec-h"><h3>سجل التواصل</h3></div>${composer()}${timeline(data.activities.filter((a) => a.contactId === c.id))}</div>`;
}

function renderDeal(H, B) {
  const d = deal(ui.drawer.id);
  if (!d) { closeDrawer(); return; }
  const c = contact(d.contactId);
  const ci = DEAL_STAGES.findIndex((s) => s.key === d.stage);
  const f = (lbl, display, name, kind, value) => field(lbl, display, { type: 'deals', id: d.id, name, kind, value });
  const prob = dealProbability(d);
  H.innerHTML = `<div class="d-head">
    <div class="d-title"><span class="av" style="width:42px;height:42px">${icon('deals', 18)}</span><div style="min-width:0"><h2>${esc(d.title)}</h2><div class="rs num">صفقة · ${money(d.amount)}</div></div><span class="x"></span>${headTools()}</div>
    <div class="toolbar">
      ${c ? `<button class="btn sm" data-act="openRecord" data-type="contact" data-id="${c.id}">${esc(c.name)}</button>` : ''}
      ${c?.phone ? `<button class="btn sm wa need-wa" data-act="drawerWhatsApp">${icon('whatsapp', 15)}إرسال واتساب</button>` : ''}
      <span class="grow"></span>
      <button class="iconbtn need-edit" data-act="editDeal" aria-label="تعديل الكل">${icon('edit')}</button>${deleteButton()}
    </div>
    <div class="steps">${DEAL_STAGES.map((s, i) => `<button data-act="dealStage" data-v="${s.key}" class="${s.key === d.stage ? `cur${s.key === 'lost' ? ' lost' : ''}` : (i < ci && d.stage !== 'lost' && s.key !== 'lost' ? 'done' : '')}">${esc(stageLabel(s.key))}</button>`).join('')}</div>
  </div>`;
  B.innerHTML = `<div class="d-main"><dl class="info">
      ${f('اسم الصفقة', esc(d.title), 'title', 'text', d.title)}${f('القيمة', `<span class="num">${money(d.amount)}</span>`, 'amount', 'number', d.amount)}
      ${f('الاحتمالية', `<span class="num">${prob}%</span>${d.probability == null ? ' <span class="rs">(حسب المرحلة)</span>' : ''}`, 'probability', 'percent', d.probability ?? '')}
      ${f('تاريخ الإغلاق المتوقع', fmtDate(d.closeDate), 'closeDate', 'date', d.closeDate)}
      ${f('المسؤول', esc(userName(d.ownerId) || '—'), 'ownerId', 'owner', d.ownerId)}${f('تاريخ الإنشاء', fmtDateTime(d.createdAt), 'createdAt', 'datetime', d.createdAt)}
      ${d.closedAt ? f('تاريخ الإغلاق', fmtDateTime(d.closedAt), 'closedAt', 'datetime', d.closedAt) : `<div><dt>آخر نشاط</dt><dd>${ago(dealLastActivity(d))}</dd></div>`}
      ${d.stage === 'lost' ? `<div><dt>سبب الخسارة</dt><dd>${esc(d.lossReason || '—')}</dd></div>` : ''}
      ${d.notes ? `<div style="grid-column:1/-1"><dt>ملاحظات</dt><dd style="white-space:pre-wrap">${esc(d.notes)}</dd></div>` : ''}
    </dl><div class="rs" style="white-space:normal">احتمالية المرحلة الافتراضية ${stageProbability(d.stage)}%. اضغط على أي قيمة لتعديلها.</div></div>
    <div class="d-side"><div class="sec-h"><h3>سجل التواصل</h3></div>${composer()}${timeline(data.activities.filter((a) => a.dealId === d.id))}</div>`;
}

const current = () => (ui.drawer?.type === 'contact' ? contact(ui.drawer.id) : deal(ui.drawer?.id));

onClick({
  closeDrawer,
  openRecord(el, e) { e.preventDefault(); openDrawer(el.dataset.type, el.dataset.id); },
  toggleFull() {
    const full = !isFull();
    try { localStorage.setItem(FULL_KEY, full ? '1' : '0'); } catch { /* storage unavailable */ }
    $('.drawer')?.classList.toggle('full', full);
    $('#dHead') && renderDrawer();
  },
  inlineEdit(el) { startEdit(el); },
  ieSave() { saveEdit(); },
  ieCancel() { cancelEdit(); },
  composerKind(el) { composerKind = el.dataset.v; refreshDrawer(); },
  async addActivity() {
    const t = $('#cText');
    const text = t.value.trim();
    if (!text) { t.focus(); return; }
    const rec = current();
    const body = { kind: composerKind, text, ...(ui.drawer.type === 'contact' ? { contactId: rec.id } : { dealId: rec.id }) };
    if (composerKind === 'task') {
      const due = $('#cDue')?.value;
      if (!due) { toast('حدد التاريخ والوقت للمهمة'); return; }
      body.dueAt = new Date(due).toISOString();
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
    if (navigator.clipboard) navigator.clipboard.writeText(v).then(() => toast('تم نسخ الرقم'), () => toast(v)); else toast(v);
  },
  deleteRecord(el) {
    const { type, id } = ui.drawer;
    confirmClick(el, async () => {
      closeDrawer();
      await deleteRecord(type === 'contact' ? 'contacts' : 'deals', id);
    }, 'تأكيد الحذف؟ اضغط مرة ثانية');
  },
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.classList?.contains('ie') && !editing) { e.preventDefault(); startEdit(e.target); }
});
window.addEventListener('open-record', (e) => openDrawer(e.detail.type, e.detail.id));
