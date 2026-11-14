// Sending WhatsApp messages: pick a template, fill in the customer's details, open WhatsApp, log it.
import { $, esc, icon } from '../lib/dom.js';
import { money, waLink } from '../lib/format.js';
import * as api from '../lib/api.js';
import { data, reload } from '../state.js';
import { OPEN_STAGES } from '../shared/constants.js';
import { onClick, onChange, onInput } from '../actions.js';
import { showModal, closeModal, varChips } from './modal.js';
import { toast } from './toast.js';

/** Placeholders a template can contain, with the name shown on the insert buttons. */
export const TEMPLATE_VARS = [['{الاسم}', 'اسم العميل'], ['{الشركة}', 'الشركة'], ['{الموظف}', 'اسم الموظف'], ['{الصفقة}', 'اسم الصفقة'], ['{المبلغ}', 'المبلغ']];
let ctx = null;

export function fillTemplate(body, c, d) {
  return String(body || '')
    .replace(/\{الاسم\}/g, c?.name || '')
    .replace(/\{الشركة\}/g, c?.company || '')
    .replace(/\{الموظف\}/g, data.me?.name || '')
    .replace(/\{الصفقة\}/g, d?.title || '')
    .replace(/\{المبلغ\}/g, d ? money(d.amount) : '');
}

function updateLink() {
  const t = $('#waText'), a = $('#waGo');
  if (t && a && ctx) a.href = `${waLink(ctx.c.phone)}?text=${encodeURIComponent(t.value)}`;
}

export function openWhatsApp(c, d) {
  if (!c?.phone) { toast('أضف رقم جوال للعميل أولاً'); return; }
  d ??= data.deals.find((x) => x.contactId === c.id && OPEN_STAGES.includes(x.stage)) || null;
  ctx = { c, d };
  const tpls = data.templates;
  showModal(`<h2>إرسال واتساب إلى ${esc(c.name)}</h2><div class="form">
    <label class="full">القالب<select id="waTpl"><option value="">رسالة بدون قالب</option>${tpls.map((t, i) => `<option value="${esc(t.id)}" ${i === 0 ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></label>
    <label class="full">نص الرسالة<textarea id="waText" rows="5">${esc(tpls[0] ? fillTemplate(tpls[0].body, c, d) : '')}</textarea></label>
    <div class="full">${varChips('waText', TEMPLATE_VARS.map(([t, n]) => [fillTemplate(t, c, d) || t, n]))}</div>
    <div class="rs full" style="white-space:normal">يرسل إلى <span dir="ltr" class="num">${esc(c.phone)}</span>. ينفتح واتساب والرسالة جاهزة، وتضغط إرسال هناك. تنحفظ الرسالة في سجل التواصل.</div></div>
    <div class="form-foot"><button class="btn" data-act="closeModal">إلغاء</button><a class="btn pri" id="waGo" target="_blank" rel="noopener" data-act="waSent" href="${esc(waLink(c.phone))}">${icon('whatsapp', 16)}فتح واتساب وإرسال</a></div>`);
  updateLink();
}

onChange((el) => {
  if (el.id !== 'waTpl' || !ctx) return false;
  const t = data.templates.find((x) => x.id === el.value);
  $('#waText').value = t ? fillTemplate(t.body, ctx.c, ctx.d) : '';
  updateLink();
  return true;
});
onInput((el) => { if (el.id !== 'waText') return false; updateLink(); return true; });

onClick({
  waSent() {
    const text = $('#waText')?.value.trim() || '';
    const c = ctx?.c, d = ctx?.d;
    setTimeout(closeModal, 60); // let the link open first
    if (!c) return;
    api.post('/activities', { kind: 'whatsapp', text: `رسالة مرسلة: ${text}`, contactId: c.id, dealId: d?.id || null })
      .then(reload).catch((e) => toast(e.message));
  },
});
