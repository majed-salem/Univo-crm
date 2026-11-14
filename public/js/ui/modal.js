import { $, esc } from '../lib/dom.js';
import { toLocalInput } from '../lib/format.js';
import { duePresets, DUE_PRESETS } from '../lib/dates.js';
import { onClick } from '../actions.js';
import { combo } from './combo.js';

let onCloseHook = null;

export function showModal(innerHtml, { onClose } = {}) {
  onCloseHook = onClose || null;
  $('#modalRoot').innerHTML = `<div class="modal"><div class="scrim" data-act="closeModal"></div><div class="modal-card" role="dialog" aria-modal="true">${innerHtml}</div></div>`;
  const first = $('#modalRoot').querySelector('input:not([type=hidden]):not([readonly]),select,textarea');
  if (first && window.matchMedia('(pointer:fine)').matches) setTimeout(() => first.focus(), 30);
}
export function closeModal() {
  $('#modalRoot').innerHTML = '';
  const hook = onCloseHook;
  onCloseHook = null;
  hook?.();
}
export const modalOpen = () => !!$('#modalRoot').innerHTML;

/** Quick due-time chips that fill a datetime-local input. */
export function dueChips(targetId) {
  return `<div class="chips">${duePresets().map((p) => `<button type="button" class="chip" data-act="duePick" data-target="${targetId}" data-preset="${p.key}">${icon_clock}${p.label}</button>`).join('')}</div>`;
}
const icon_clock = '<svg class="i" style="width:13px;height:13px" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>';

/** Chips that insert a placeholder (e.g. {الاسم}) where the cursor is in a textarea. */
export function varChips(targetId, vars) {
  return `<div class="chips" style="margin-top:6px"><span class="rs">إدراج:</span>${vars.map(([token, name]) => `<button type="button" class="chip" data-act="insertVar" data-target="${targetId}" data-v="${esc(token)}">+ ${esc(name)}</button>`).join('')}</div>`;
}

onClick({
  closeModal,
  insertVar(el) {
    const t = document.getElementById(el.dataset.target);
    if (!t) return;
    const token = el.dataset.v;
    const start = t.selectionStart ?? t.value.length, end = t.selectionEnd ?? t.value.length;
    t.value = t.value.slice(0, start) + token + t.value.slice(end);
    t.focus();
    t.setSelectionRange(start + token.length, start + token.length);
    t.dispatchEvent(new Event('input', { bubbles: true }));
  },
  duePick(el) {
    const input = document.getElementById(el.dataset.target);
    const preset = DUE_PRESETS.find((p) => p.key === el.dataset.preset);
    if (input && preset) { input.value = toLocalInput(preset.get(new Date())); input.dispatchEvent(new Event('input', { bubbles: true })); }
  },
});

/**
 * Generic form dialog.
 * field: { k, l, type: text|tel|email|number|date|datetime|select|textarea|checkbox, req, full, options:[[value,label]], blank, list:[..], hint }
 * onSave(values) may return false to keep the dialog open (e.g. the server rejected it).
 */
export function openForm({ title, fields, values = {}, onSave, submit = 'حفظ', note = '' }) {
  const body = fields.map((f) => {
    const id = `ff_${f.k}`;
    let v = values[f.k] ?? f.def ?? '';
    if (f.type === 'datetime' && v) v = toLocalInput(new Date(v));
    let input;
    if (f.type === 'combo') {
      input = combo({ id, value: v, options: f.blank !== undefined ? [['', f.blank], ...f.options] : f.options, placeholder: f.blank || 'اختر' });
    } else if (f.type === 'select') {
      input = `<select id="${id}" name="${f.k}">${f.blank !== undefined ? `<option value="">${esc(f.blank)}</option>` : ''}${f.options.map(([ov, ol]) => `<option value="${esc(ov)}" ${String(ov) === String(v) ? 'selected' : ''}>${esc(ol)}</option>`).join('')}</select>`;
    } else if (f.type === 'textarea') {
      input = `<textarea id="${id}" name="${f.k}" rows="${f.rows || 3}">${esc(v)}</textarea>${f.vars ? varChips(id, f.vars) : ''}`;
    } else if (f.type === 'checkbox') {
      return `<label class="check ${f.full ? 'full' : ''}"><input type="checkbox" id="${id}" name="${f.k}" ${v ? 'checked' : ''}>${esc(f.l)}</label>`;
    } else {
      const type = f.type === 'datetime' ? 'datetime-local' : f.type || 'text';
      const extra = [
        f.list ? `list="dl_${f.k}"` : '',
        f.type === 'tel' || f.type === 'email' ? 'dir="ltr" style="text-align:right"' : '',
        f.type === 'number' ? 'min="0" step="any" inputmode="decimal"' : '',
        f.autocomplete ? `autocomplete="${f.autocomplete}"` : '',
      ].join(' ');
      input = `<input id="${id}" name="${f.k}" type="${type}" value="${esc(v)}" ${extra}>${f.list ? `<datalist id="dl_${f.k}">${f.list.map((o) => `<option value="${esc(o)}">`).join('')}</datalist>` : ''}`;
      if (f.type === 'datetime') input += dueChips(id);
    }
    // A combo holds buttons, so it is wrapped in a div rather than a <label> (labels forward clicks).
    const tag = f.type === 'combo' ? 'div' : 'label';
    return `<${tag} class="flabel ${f.full || f.type === 'datetime' ? 'full' : ''}">${esc(f.l)}${f.req ? ' *' : ''}${input}${f.hint ? `<span class="rs" style="white-space:normal">${esc(f.hint)}</span>` : ''}</${tag}>`;
  }).join('');

  showModal(`<h2>${esc(title)}</h2><form id="theForm" novalidate><div class="form">${note ? `<div class="note full">${note}</div>` : ''}${body}<div class="err" id="formErr" role="alert"></div></div>
    <div class="form-foot"><button type="button" class="btn" data-act="closeModal">إلغاء</button><button class="btn pri" type="submit" id="formSubmit">${esc(submit)}</button></div></form>`);

  const form = $('#theForm');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const out = {};
    for (const f of fields) {
      const el = form.elements[f.k];
      if (f.type === 'checkbox') { out[f.k] = el.checked; continue; }
      let v = el.value.trim();
      if (f.type === 'number') v = v === '' ? 0 : Number(v);
      if (f.type === 'datetime') v = v ? new Date(v).toISOString() : null;
      out[f.k] = v;
    }
    const missing = fields.filter((f) => f.req && (out[f.k] === '' || out[f.k] === null));
    if (missing.length) { $('#formErr').textContent = `أكمل الحقول المطلوبة: ${missing.map((f) => f.l).join('، ')}`; return; }
    const btn = $('#formSubmit');
    btn.disabled = true;
    const keep = (await onSave(out)) === false;
    if (keep) { btn.disabled = false; return; }
    closeModal();
  });
}

/** Two-step confirm on the same button: first click arms it, second click within 4s runs fn. */
export function confirmClick(el, fn, label = 'اضغط للتأكيد') {
  if (el.dataset.armed === '1') { el.dataset.armed = ''; fn(); return; }
  el.dataset.armed = '1';
  const original = el.innerHTML;
  el.textContent = label;
  setTimeout(() => { if (el.isConnected && el.dataset.armed === '1') { el.dataset.armed = ''; el.innerHTML = original; } }, 4000);
}
