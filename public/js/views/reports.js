import { $, esc, icon, STAR } from '../lib/dom.js';
import { inRange } from '../lib/dates.js';
import * as api from '../lib/api.js';
import { ui, data, can, userName, ownerNames, saveFilters, rerender, reload } from '../state.js';
import { onClick, onChange, onInput, onAnyClick } from '../actions.js';
import { rangeControl, resolved } from '../ui/daterange.js';
import { drawReportChart } from '../ui/charts.js';
import { showModal, closeModal, confirmClick } from '../ui/modal.js';
import { toast } from '../ui/toast.js';
import { BUILTIN_GROUPS, CUSTOM, customKind, describeCustom, runCustom } from '../reports/definitions.js';

const P = ui.picker;

function groups() {
  const custom = data.reportDefs.map((r) => ({ id: `cr:${r.id}`, title: r.name, src: describeCustom(r.config), def: r, run: (ctx) => runCustom(r.config, ctx) }));
  return [...BUILTIN_GROUPS, { title: 'تقاريري المخصصة', custom: true, items: custom }];
}
const allReports = () => groups().flatMap((g) => g.items);
const isFav = (id) => data.favorites.includes(id);

function current() {
  const r = allReports().find((x) => x.id === ui.F.report) || BUILTIN_GROUPS[0].items[0];
  const range = resolved('reports');
  const ctx = {
    inRange: (v) => (r.fixedPeriod ? true : inRange(v, range)),
    own: (x) => ui.F.rOwner === 'all' || userName(x.ownerId) === ui.F.rOwner,
  };
  return { r, res: r.run(ctx) };
}

function pickList(curId) {
  const q = P.q.trim().toLowerCase();
  const item = (i) => `<div class="pk-item ${i.id === curId ? 'on' : ''}"><button class="pk-name" data-act="pickReport" data-v="${esc(i.id)}">${esc(i.title)}</button><button class="pk-star ${isFav(i.id) ? 'fav' : ''}" data-act="toggleFav" data-v="${esc(i.id)}" aria-pressed="${isFav(i.id)}" aria-label="المفضلة">${STAR}</button></div>`;
  const all = allReports();
  if (q) { const m = all.filter((i) => i.title.toLowerCase().includes(q)); return m.length ? m.map(item).join('') : '<div class="empty">ما فيه نتيجة</div>'; }
  const favs = all.filter((i) => isFav(i.id));
  let h = favs.length ? `<div class="pk-h">المفضلة</div>${favs.map(item).join('')}` : '';
  for (const g of groups()) if (g.items.length) h += `<div class="pk-h">${esc(g.title)}</div>${g.items.map(item).join('')}`;
  return h;
}

export function render() {
  const { r, res } = current();
  const favs = allReports().filter((i) => isFav(i.id));
  const table = res.rows.length
    ? `<table><thead><tr>${res.cols.map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${res.rows.map((row) => `<tr>${row.map((c, i) => `<td class="${i ? 'num' : 'name'}">${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody>${res.foot ? `<tfoot><tr>${res.foot.map((c, i) => `<td class="${i ? 'num' : ''}">${esc(c)}</td>`).join('')}</tr></tfoot>` : ''}</table>`
    : '<div class="empty">لا توجد بيانات لهذه الفترة</div>';
  return `<div class="rep-top">
    <div class="rep-pick">
      <button class="rep-btn" data-act="pickToggle" aria-haspopup="true" aria-expanded="${P.open}">${icon('reports')}<span class="rt">${esc(r.title)}</span>${icon('chev', 16, 'chev')}</button>
      <div class="pk" id="pk" ${P.open ? '' : 'hidden'}>
        <div class="pk-search">${icon('search', 16)}<input id="repQ" placeholder="ابحث عن تقرير" autocomplete="off" value="${esc(P.q)}"></div>
        <div class="pk-list" id="pkList">${pickList(r.id)}</div>
        <button class="pk-new need-cr" data-act="customNew">+ تقرير مخصص</button>
      </div>
    </div>
    <button class="pk-star big ${isFav(r.id) ? 'fav' : ''}" data-act="toggleFav" data-v="${esc(r.id)}" aria-pressed="${isFav(r.id)}" aria-label="المفضلة">${STAR}</button>
    <span class="iconbtn" title="${esc(r.src)}" aria-label="${esc(r.src)}">${icon('db', 17)}</span>
    <span class="grow"></span>
    ${r.def ? `<button class="iconbtn need-cr" data-act="customEdit" aria-label="تعديل التقرير">${icon('edit')}</button><button class="iconbtn need-cr" data-act="customDelete" aria-label="حذف التقرير">${icon('trash')}</button>` : ''}
    ${r.fixedPeriod ? '' : rangeControl('reports')}
    <select class="field" data-f="rOwner" aria-label="المسؤول"><option value="all">كل المسؤولين</option>${ownerNames().map((x) => `<option ${ui.F.rOwner === x ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select>
  </div>
  ${favs.length ? `<div class="fav-bar">${favs.map((i) => `<button class="chip" data-act="pickReport" data-v="${esc(i.id)}" aria-pressed="${i.id === r.id}">${STAR}${esc(i.title)}</button>`).join('')}</div>` : ''}
  <div class="panel">
    <div class="rep-sum">${res.sum.map((x) => `<div><b class="num">${esc(x[1])}</b><span>${esc(x[0])}</span></div>`).join('')}</div>
    ${res.chart && res.rows.length ? '<div class="panel-b"><div class="chart-box"><canvas id="chRep"></canvas></div></div>' : ''}
    <div class="tbl-wrap" style="border-top:1px solid var(--line)">${table}</div>
  </div>`;
}

export function after() {
  const list = $('#pkList');
  if (list) list.scrollTop = P.scroll;
  const { res } = current();
  if (res.rows.length) drawReportChart('chRep', res.chart);
}

/** Called before the view re-renders so the list keeps its scroll position. */
export function beforeRender() {
  const list = $('#pkList');
  if (list && P.open) P.scroll = list.scrollTop;
}

function setPicker(open) {
  P.open = open;
  const pk = $('#pk'), btn = $('.rep-btn'), list = $('#pkList');
  if (!open && list) P.scroll = list.scrollTop;
  if (pk) pk.hidden = !open;
  if (btn) btn.setAttribute('aria-expanded', String(open));
  if (open) {
    if (list) list.scrollTop = P.scroll;
    if (window.matchMedia('(pointer:fine)').matches) $('#repQ')?.focus();
  }
}

// ---- custom report builder ----
let draft = null;
function openBuilder(def) {
  draft = def ? { id: def.id, name: def.name, ...def.config } : { id: null, name: '', src: 'deals', group: 'stage', metric: 'count', status: 'all', source: 'all', dateField: 'createdAt', chart: 'bar' };
  renderBuilder();
}
function renderBuilder() {
  const nameEl = $('#cr_name');
  if (nameEl) draft.name = nameEl.value;
  const kind = customKind(draft.src);
  const groupsForKind = CUSTOM.groups[kind];
  if (!groupsForKind.some((g) => g[0] === draft.group)) draft.group = groupsForKind[0][0];
  if (kind !== 'deals') Object.assign(draft, { metric: 'count', status: 'all', dateField: 'createdAt' });
  const sel = (k, opts, l) => `<label>${l}<select data-cr="${k}" id="cr_${k}">${opts.map(([v, t]) => `<option value="${esc(v)}" ${String(draft[k]) === String(v) ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`;
  showModal(`<h2>${draft.id ? 'تعديل التقرير' : 'تقرير مخصص جديد'}</h2><div class="form">
    <label class="full">اسم التقرير *<input id="cr_name" value="${esc(draft.name)}" placeholder="مثال: مبيعات واتساب حسب المسؤول" maxlength="120"></label>
    ${sel('src', CUSTOM.sources, 'مصدر البيانات')}${sel('group', groupsForKind, 'التجميع حسب')}
    ${kind === 'deals' ? sel('status', CUSTOM.statuses, 'حالة الصفقات') + sel('metric', CUSTOM.metrics, 'المقياس') + sel('dateField', CUSTOM.dateFields, 'الفترة تُحسب حسب') : ''}
    ${sel('source', CUSTOM.sourceFilter(), 'فلتر مصدر العميل')}${sel('chart', CUSTOM.charts, 'شكل العرض')}
    <div class="note full">${esc(describeCustom(draft))}</div><div class="err" id="formErr"></div></div>
    <div class="form-foot"><button class="btn" data-act="closeModal">إلغاء</button><button class="btn pri" data-act="customSave">حفظ التقرير</button></div>`);
}

onChange((el) => {
  if (!el.dataset.cr || !draft) return false;
  draft[el.dataset.cr] = el.value;
  renderBuilder();
  return true;
});
onInput((el) => {
  if (el.id !== 'repQ') return false;
  P.q = el.value;
  const list = $('#pkList');
  if (list) { list.innerHTML = pickList(current().r.id); list.scrollTop = 0; }
  return true;
});
document.addEventListener('keydown', (e) => {
  if (e.target.id === 'repQ' && e.key === 'Enter') { e.preventDefault(); $('#pkList .pk-name')?.click(); }
  if (e.key === 'Escape' && P.open) setPicker(false);
});
onAnyClick((e) => { if (P.open && !e.target.closest('.rep-pick')) setPicker(false); });

onClick({
  pickToggle() { setPicker(!P.open); },
  pickReport(el) {
    const list = $('#pkList');
    if (list && P.open) P.scroll = list.scrollTop;
    P.open = false;
    ui.F.report = el.dataset.v;
    saveFilters();
    rerender();
  },
  async toggleFav(el) {
    const key = el.dataset.v;
    const list = $('#pkList');
    if (list && P.open) P.scroll = list.scrollTop;
    const on = isFav(key);
    data.favorites = on ? data.favorites.filter((x) => x !== key) : [...data.favorites, key];
    rerender();
    try { await (on ? api.del(`/reports/favorites/${encodeURIComponent(key)}`) : api.put(`/reports/favorites/${encodeURIComponent(key)}`)); }
    catch (e) { toast(e.message); await reload(); }
  },
  customNew() { setPicker(false); openBuilder(null); },
  customEdit() { const r = current().r; if (r.def) openBuilder(r.def); },
  customDelete(el) {
    const r = current().r;
    if (!r.def) return;
    confirmClick(el, async () => {
      try { await api.del(`/reports/${r.def.id}`); ui.F.report = 'funnel'; await reload(); toast('تم حذف التقرير'); } catch (e) { toast(e.message); }
    }, 'تأكيد؟');
  },
  async customSave() {
    draft.name = $('#cr_name')?.value.trim() || '';
    if (!draft.name) { $('#formErr').textContent = 'اكتب اسم التقرير'; return; }
    const { id, name, ...config } = draft;
    try {
      const saved = id ? await api.patch(`/reports/${id}`, { name, config }) : await api.post('/reports', { name, config });
      closeModal();
      ui.F.report = `cr:${saved.id}`;
      saveFilters();
      await reload();
      toast('تم حفظ التقرير');
    } catch (e) { $('#formErr').textContent = e.message; }
  },
});

export const canSee = () => can('reports');
