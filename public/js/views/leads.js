import { esc } from '../lib/dom.js';
import { fmtDateTime, ago } from '../lib/format.js';
import { inRange } from '../lib/dates.js';
import { ui, leads, userName, lastActivity, ownerNames } from '../state.js';
import { LEAD_STATUSES, SOURCES } from '../shared/constants.js';
import { rangeControl, resolved } from '../ui/daterange.js';
import { leadPill } from '../ui/pills.js';

export function render() {
  const F = ui.F;
  const q = F.leadQ.trim().toLowerCase();
  const range = resolved('leads');
  const base = leads().filter((c) =>
    (F.leadSrc === 'all' || c.source === F.leadSrc)
    && (F.leadOwner === 'all' || userName(c.ownerId) === F.leadOwner)
    && inRange(c.createdAt, range)
    && (!q || [c.name, c.company, c.phone, c.email, c.city].join(' ').toLowerCase().includes(q)));
  const list = base.filter((c) => F.leadSt === 'all' || c.status === F.leadSt);
  const tabs = [['all', 'الكل', base.length], ...LEAD_STATUSES.map((s) => [s.key, s.label, base.filter((c) => c.status === s.key).length])];
  const rows = list.map((c) => `<tr class="click" data-act="openRecord" data-type="contact" data-id="${c.id}">
    <td class="name">${esc(c.name)}</td><td>${esc(c.company || '—')}</td><td class="num" dir="ltr" style="text-align:end">${esc(c.phone || '—')}</td>
    <td>${esc(c.source || '—')}</td><td>${leadPill(c)}</td><td>${esc(userName(c.ownerId) || '—')}</td><td class="num">${fmtDateTime(c.createdAt)}</td><td>${ago(lastActivity(c.id))}</td></tr>`).join('');
  return `
  <div class="toolbar">
    <input class="field" id="fLeadQ" data-f="leadQ" value="${esc(F.leadQ)}" placeholder="بحث في الليدات" style="max-width:260px;flex:1">
    <select class="field" data-f="leadSrc" aria-label="المصدر"><option value="all">كل المصادر</option>${SOURCES.map((s) => `<option ${F.leadSrc === s ? 'selected' : ''}>${s}</option>`).join('')}</select>
    <select class="field" data-f="leadOwner" aria-label="المسؤول"><option value="all">كل المسؤولين</option>${ownerNames().map((s) => `<option ${F.leadOwner === s ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select>
    ${rangeControl('leads')}
    <span class="grow"></span>
    <button class="btn pri need-edit" data-act="newLead">ليد جديد</button>
  </div>
  <div class="tabs">${tabs.map((t) => `<button data-act="setF" data-k="leadSt" data-v="${t[0]}" aria-pressed="${F.leadSt === t[0]}">${t[1]}<span class="c num">${t[2]}</span></button>`).join('')}</div>
  <div class="panel tbl-wrap">${list.length ? `<table><thead><tr><th>الاسم</th><th>الشركة</th><th>الجوال</th><th>المصدر</th><th>الحالة</th><th>المسؤول</th><th>تاريخ الإضافة</th><th>آخر نشاط</th></tr></thead><tbody>${rows}</tbody></table>` : '<div class="empty-big"><strong>لا توجد ليدات هنا</strong><span>غيّر الفلتر أو الفترة، أو أضف ليد جديد.</span></div>'}</div>`;
}
