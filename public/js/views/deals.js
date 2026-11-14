import { esc } from '../lib/dom.js';
import { money, moneyShort, fmtDate } from '../lib/format.js';
import { inRange } from '../lib/dates.js';
import { ui, data, can, contact, deal, userName, ownerNames } from '../state.js';
import { DEAL_STAGES, OPEN_STAGES } from '../shared/constants.js';
import { rangeControl, resolved } from '../ui/daterange.js';
import { setDealStage } from '../ui/records.js';

export function render() {
  const F = ui.F;
  const q = F.dealQ.trim().toLowerCase();
  const range = resolved('deals');
  const ds = data.deals.filter((d) => (F.dealOwner === 'all' || userName(d.ownerId) === F.dealOwner)
    && inRange(d.createdAt, range)
    && (!q || `${d.title} ${contact(d.contactId)?.name || ''}`.toLowerCase().includes(q)));
  const todayStr = new Date().toISOString().slice(0, 10);
  const draggable = can('edit');
  const cols = DEAL_STAGES.map((s, i) => {
    const items = ds.filter((d) => d.stage === s.key).sort((a, b) => (a.closeDate || '9').localeCompare(b.closeDate || '9'));
    const total = items.reduce((t, d) => t + (+d.amount || 0), 0);
    const color = s.key === 'won' ? 'var(--good)' : s.key === 'lost' ? 'var(--bad)' : `var(--c${i + 1})`;
    const cards = items.map((d) => {
      const c = contact(d.contactId);
      const late = OPEN_STAGES.includes(s.key) && d.closeDate && d.closeDate < todayStr;
      return `<div class="card" draggable="${draggable}" data-drag="${d.id}" data-act="openRecord" data-type="deal" data-id="${d.id}">
        <div class="rt">${esc(d.title)}</div><div class="rs">${esc(c ? c.name : 'بدون عميل')}</div>
        <div class="meta"><span class="amt num">${money(d.amount)}</span>${late ? '<span class="pill bad">متأخرة</span>' : `<span class="num">${fmtDate(d.closeDate)}</span>`}</div>
        ${d.ownerId ? `<div class="meta"><span>${esc(userName(d.ownerId))}</span></div>` : ''}</div>`;
    }).join('');
    return `<div class="col" data-drop="${s.key}"><div class="col-top" style="background:${color}"></div><div class="col-h"><b>${s.label}</b><span class="num">${items.length} · ${moneyShort(total)}</span></div>${cards || '<div class="rs" style="text-align:center;padding:12px 0">اسحب صفقة إلى هنا</div>'}</div>`;
  }).join('');
  const open = ds.filter((d) => OPEN_STAGES.includes(d.stage));
  return `
  <div class="toolbar">
    <input class="field" id="fDealQ" data-f="dealQ" value="${esc(F.dealQ)}" placeholder="بحث في الصفقات" style="max-width:240px;flex:1">
    <select class="field" data-f="dealOwner" aria-label="المسؤول"><option value="all">كل المسؤولين</option>${ownerNames().map((s) => `<option ${F.dealOwner === s ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select>
    ${rangeControl('deals')}
    <span class="rs num">مفتوحة: ${open.length} · ${money(open.reduce((t, d) => t + (+d.amount || 0), 0))}</span>
    <span class="grow"></span>
    <button class="btn pri need-edit" data-act="newDeal">صفقة جديدة</button>
  </div>
  <div class="board">${cols}</div>`;
}

// Drag and drop between stage columns.
let dragId = null;
document.addEventListener('dragstart', (e) => {
  const c = e.target.closest?.('[data-drag]');
  if (!c) return;
  dragId = c.dataset.drag;
  e.dataTransfer.effectAllowed = 'move';
  try { e.dataTransfer.setData('text/plain', dragId); } catch { /* old browsers */ }
});
document.addEventListener('dragover', (e) => {
  const col = e.target.closest?.('[data-drop]');
  if (!col || !dragId) return;
  e.preventDefault();
  document.querySelectorAll('.col.over').forEach((x) => x !== col && x.classList.remove('over'));
  col.classList.add('over');
});
document.addEventListener('dragleave', (e) => {
  const col = e.target.closest?.('[data-drop]');
  if (col && !col.contains(e.relatedTarget)) col.classList.remove('over');
});
document.addEventListener('drop', (e) => {
  const col = e.target.closest?.('[data-drop]');
  if (!col || !dragId) return;
  e.preventDefault();
  const d = deal(dragId);
  dragId = null;
  col.classList.remove('over');
  if (d && d.stage !== col.dataset.drop) setDealStage(d, col.dataset.drop);
});
document.addEventListener('dragend', () => { dragId = null; document.querySelectorAll('.col.over').forEach((x) => x.classList.remove('over')); });
