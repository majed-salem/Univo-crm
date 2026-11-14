import { $, esc, icon, STAR } from '../lib/dom.js';
import { inRange } from '../lib/dates.js';
import * as api from '../lib/api.js';
import { ui, data, can, userName, ownerNames, saveFilters, rerender, reload } from '../state.js';
import { onClick, onInput, onAnyClick } from '../actions.js';
import { rangeControl, resolved } from '../ui/daterange.js';
import { drawReportChart } from '../ui/charts.js';
import { showModal, closeModal, confirmClick } from '../ui/modal.js';
import { toast } from '../ui/toast.js';
import { BUILTIN_GROUPS, CUSTOM, customKind, describeCustom, runCustom, normalizeConfig, stages, statuses, sources } from '../reports/definitions.js';
import { activeUsers } from '../state.js';
import { destroyChart } from '../ui/charts.js';

const P = ui.picker;
let srcOpen = false;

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
    <div class="src-wrap"><button class="btn sm" data-act="srcToggle" aria-expanded="${srcOpen}">${icon('db', 15)}مصدر البيانات</button>${srcOpen ? `<div class="src-pop">${esc(r.src)}</div>` : ''}</div>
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

// ---- custom report builder: choices on one side, live preview on the other ----
let draft = null;
const previewCtx = () => ({ inRange: (v) => inRange(v, resolved('reports')), own: () => true });

function chipGroup(key, options, single = false) {
  const val = draft[key];
  return `<div class="chips">${options.map(([v, l]) => {
    const on = single ? val === v : val.includes(v);
    return `<button type="button" class="chip" data-act="crChip" data-k="${key}" data-v="${esc(v)}" data-single="${single ? 1 : ''}" aria-pressed="${on}">${esc(l)}</button>`;
  }).join('')}</div>`;
}

function builderBody() {
  draft = { ...draft, ...normalizeConfig(draft) };
  const kind = customKind(draft.src);
  const sec = (title, hint, html) => `<section class="cr-sec"><h4>${title}${hint ? `<span class="rs"> ${hint}</span>` : ''}</h4>${html}</section>`;
  return `
    ${sec('1. من وين يسحب', '', chipGroup('src', CUSTOM.sources, true))}
    ${sec('2. التجميع حسب', '', chipGroup('group', CUSTOM.groups[kind], true))}
    ${kind === 'deals' ? sec('3. المقاييس', '(اختر واحد أو أكثر)', chipGroup('metrics', CUSTOM.metrics)) : ''}
    ${kind === 'deals' ? sec('المراحل', '(بدون اختيار = الكل)', chipGroup('stages', stages().map((x) => [x.key, x.label]))) : ''}
    ${kind === 'contacts' ? sec('الحالات', '(بدون اختيار = الكل)', chipGroup('statuses', [...statuses().map((x) => [x.key, x.label]), ['converted', 'عميل']])) : ''}
    ${sec('المصادر', '(بدون اختيار = الكل)', chipGroup('sources', sources().map((x) => [x, x])))}
    ${sec('المسؤولين', '(بدون اختيار = الكل)', chipGroup('owners', activeUsers().map((u) => [u.id, u.name])))}
    ${kind === 'deals' ? sec('الفترة تُحسب حسب', '', chipGroup('dateField', CUSTOM.dateFields, true)) : ''}
    ${sec('شكل العرض', '', chipGroup('chart', CUSTOM.charts, true))}`;
}

function previewHtml() {
  const res = runCustom(draft, previewCtx());
  const rows = res.rows.slice(0, 8);
  return `<div class="rs" style="white-space:normal">${esc(describeCustom(draft))}</div>
    <div class="rep-sum" style="padding:8px 0">${res.sum.map((x) => `<div><b class="num">${esc(x[1])}</b><span>${esc(x[0])}</span></div>`).join('')}</div>
    ${res.chart ? '<div class="chart-box" style="height:200px"><canvas id="chPreview"></canvas></div>' : ''}
    <div class="tbl-wrap">${rows.length ? `<table><thead><tr>${res.cols.map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${rows.map((row) => `<tr>${row.map((c, i) => `<td class="${i ? 'num' : 'name'}">${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>${res.rows.length > 8 ? `<div class="rs" style="padding:6px">و ${res.rows.length - 8} صفوف أخرى</div>` : ''}` : '<div class="empty">لا توجد بيانات بهذه الاختيارات</div>'}</div>`;
}

function refreshBuilder() {
  const opts = $('#crOpts'), prev = $('#crPreview');
  if (!opts || !prev) return;
  const sc = opts.scrollTop;
  opts.innerHTML = builderBody();
  opts.scrollTop = sc;
  destroyChart('chPreview');
  prev.innerHTML = previewHtml();
  const res = runCustom(draft, previewCtx());
  if (res.chart) drawReportChart('chPreview', res.chart);
}

function openBuilder(def) {
  draft = def ? { id: def.id, name: def.name, ...normalizeConfig(def.config) } : { id: null, name: '', ...normalizeConfig({ src: 'deals', group: 'stage', metrics: ['count', 'sum'] }) };
  showModal(`<div class="cr-head"><h2>${draft.id ? 'تعديل التقرير' : 'تقرير مخصص جديد'}</h2><input id="cr_name" class="field" value="${esc(draft.name)}" placeholder="اسم التقرير، مثال: مبيعات واتساب حسب المسؤول" maxlength="120"></div>
    <div class="cr-grid"><div class="cr-opts" id="crOpts"></div><div class="cr-preview"><div class="pk-h" style="padding:0 0 6px">معاينة مباشرة (${esc(rangeLabelFor())})</div><div id="crPreview"></div></div></div>
    <div class="err" id="formErr" style="padding:0 20px"></div>
    <div class="form-foot"><button class="btn" data-act="closeModal">إلغاء</button><button class="btn pri" data-act="customSave">حفظ التقرير</button></div>`, { onClose: () => rerender() });
  document.querySelector('.modal-card').classList.add('wide');
  refreshBuilder();
}
const rangeLabelFor = () => document.querySelector('.dr-btn .rt')?.textContent || 'كل الفترات';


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
onAnyClick((e) => {
  if (P.open && !e.target.closest('.rep-pick')) setPicker(false);
  if (srcOpen && !e.target.closest('.src-wrap')) { srcOpen = false; rerender(); }
});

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
  srcToggle() { srcOpen = !srcOpen; rerender(); },
  crChip(el) {
    const { k, v } = el.dataset;
    if (el.dataset.single) draft[k] = v;
    else {
      const list = draft[k].includes(v) ? draft[k].filter((x) => x !== v) : [...draft[k], v];
      if (k === 'metrics' && !list.length) return; // keep at least one metric
      draft[k] = list;
    }
    if (k === 'src') draft = { ...draft, ...normalizeConfig({ ...draft, group: '' }) };
    refreshBuilder();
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
    const { id, name, ...rest } = draft;
    const config = normalizeConfig(rest);
    delete config.metric; delete config.status; delete config.source;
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
