// Date-range picker: ready-made periods, exact dates with time, and named periods each user can save.
import { esc, icon } from '../lib/dom.js';
import { toLocalInput } from '../lib/format.js';
import { RANGE_PRESETS, resolveRange, rangeLabel, rangeSpan } from '../lib/dates.js';
import { ui, data, saveFilters, rerender } from '../state.js';
import { onClick, onAnyClick } from '../actions.js';
import { patch } from '../lib/api.js';
import { toast } from './toast.js';

export const getRange = (key) => ui.F.ranges?.[key] || { preset: 'all' };
export const resolved = (key) => resolveRange(getRange(key));
const savedRanges = () => data.me?.uiPrefs?.savedRanges || [];

function setRange(key, value) {
  ui.F.ranges = { ...ui.F.ranges, [key]: value };
  ui.rangeOpen = null;
  saveFilters();
  rerender();
}

export function rangeControl(key) {
  const r = getRange(key);
  const open = ui.rangeOpen === key;
  return `<div class="dr" data-dr="${key}">
    <button type="button" class="dr-btn" data-act="drToggle" data-key="${key}" aria-expanded="${open}" title="${esc(rangeSpan(r))}">${icon('calendar', 16)}<span class="rt">${esc(rangeLabel(r))}</span>${icon('chev', 14)}</button>
    ${open ? popover(key, r) : ''}
  </div>`;
}

function popover(key, r) {
  const { from, to } = resolveRange(r);
  const saved = savedRanges();
  return `<div class="dr-pop" role="dialog" aria-label="اختيار الفترة">
    <div class="dr-presets">
      ${RANGE_PRESETS.map((p) => `<button type="button" data-act="drPreset" data-key="${key}" data-v="${p.key}" aria-pressed="${r.preset === p.key}" title="${esc(rangeSpan({ preset: p.key }))}">${p.label}</button>`).join('')}
      ${saved.length ? `<div class="pk-h">فتراتي المحفوظة</div>${saved.map((s) => `<div class="dr-saved"><button type="button" data-act="drSaved" data-key="${key}" data-id="${esc(s.id)}" aria-pressed="${r.preset === 'saved' && r.id === s.id}">${esc(s.name)}</button><button type="button" class="iconbtn" data-act="drDelSaved" data-id="${esc(s.id)}" aria-label="حذف ${esc(s.name)}">${icon('close', 14)}</button></div>`).join('')}` : ''}
    </div>
    <div class="dr-custom">
      <label>من<input type="datetime-local" id="dr_from_${key}" value="${toLocalInput(from)}"></label>
      <label>إلى<input type="datetime-local" id="dr_to_${key}" value="${toLocalInput(to)}"></label>
      <button type="button" class="btn pri" data-act="drApply" data-key="${key}">تطبيق</button>
      <div class="dr-span">${esc(rangeSpan(r) || 'كل الفترات')}</div>
      <label>حفظ هذه الفترة باسم<input id="dr_name_${key}" placeholder="مثال: موسم رمضان" maxlength="40"></label>
      <button type="button" class="btn" data-act="drSave" data-key="${key}">حفظ كفترة جاهزة</button>
    </div>
  </div>`;
}

function readCustom(key) {
  const f = document.getElementById(`dr_from_${key}`)?.value;
  const t = document.getElementById(`dr_to_${key}`)?.value;
  return { from: f ? new Date(f).toISOString() : null, to: t ? new Date(t).toISOString() : null };
}

async function saveRanges(list) {
  await patch('/me', { uiPrefs: { savedRanges: list } });
  data.me.uiPrefs = { ...(data.me.uiPrefs || {}), savedRanges: list };
}

onAnyClick((e) => {
  if (ui.rangeOpen && !e.target.closest('.dr')) { ui.rangeOpen = null; rerender(); }
});

onClick({
  drToggle(el) { ui.rangeOpen = ui.rangeOpen === el.dataset.key ? null : el.dataset.key; rerender(); },
  drPreset(el) { setRange(el.dataset.key, { preset: el.dataset.v }); },
  drSaved(el) {
    const s = savedRanges().find((x) => x.id === el.dataset.id);
    if (s) setRange(el.dataset.key, { preset: 'saved', ...s });
  },
  drApply(el) {
    const { from, to } = readCustom(el.dataset.key);
    if (from && to && from > to) { toast('تاريخ البداية بعد تاريخ النهاية'); return; }
    setRange(el.dataset.key, from || to ? { preset: 'custom', from, to } : { preset: 'all' });
  },
  async drSave(el) {
    const key = el.dataset.key;
    const name = document.getElementById(`dr_name_${key}`)?.value.trim();
    const { from, to } = readCustom(key);
    if (!name) { toast('اكتب اسم للفترة'); return; }
    if (!from && !to) { toast('حدد تاريخ البداية أو النهاية'); return; }
    if (from && to && from > to) { toast('تاريخ البداية بعد تاريخ النهاية'); return; }
    const item = { id: Math.random().toString(36).slice(2, 10), name, from, to };
    try {
      await saveRanges([...savedRanges(), item].slice(-20));
      setRange(key, { preset: 'saved', ...item });
      toast('تم حفظ الفترة');
    } catch (e) { toast(e.message); }
  },
  async drDelSaved(el) {
    try { await saveRanges(savedRanges().filter((x) => x.id !== el.dataset.id)); rerender(); } catch (e) { toast(e.message); }
  },
});
