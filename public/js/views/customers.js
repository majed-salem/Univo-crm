import { esc } from '../lib/dom.js';
import { money, ago } from '../lib/format.js';
import { ui, data, customers, userName, lastActivity } from '../state.js';
import { OPEN_STAGES } from '../shared/constants.js';

export function render() {
  const q = ui.F.custQ.trim().toLowerCase();
  const list = customers()
    .filter((c) => !q || [c.name, c.company, c.phone, c.email, c.city].join(' ').toLowerCase().includes(q))
    .sort((a, b) => (b.convertedAt || b.createdAt).localeCompare(a.convertedAt || a.createdAt));
  const rows = list.map((c) => {
    const ds = data.deals.filter((d) => d.contactId === c.id);
    const won = ds.filter((d) => d.stage === 'won').reduce((s, d) => s + (+d.amount || 0), 0);
    return `<tr class="click" data-act="openRecord" data-type="contact" data-id="${c.id}"><td class="name">${esc(c.name)}</td><td>${esc(c.company || '—')}</td><td class="num" dir="ltr" style="text-align:end">${esc(c.phone || '—')}</td><td>${esc(c.city || '—')}</td><td class="num">${ds.filter((d) => OPEN_STAGES.includes(d.stage)).length}</td><td class="num">${money(won)}</td><td>${ago(lastActivity(c.id))}</td><td>${esc(userName(c.ownerId) || '—')}</td></tr>`;
  }).join('');
  return `
  <div class="toolbar"><input class="field" id="fCustQ" data-f="custQ" value="${esc(ui.F.custQ)}" placeholder="بحث في العملاء" style="max-width:280px;flex:1"></div>
  <div class="panel tbl-wrap">${list.length
    ? `<table><thead><tr><th>الاسم</th><th>الشركة</th><th>الجوال</th><th>المدينة</th><th>صفقات مفتوحة</th><th>إجمالي المبيعات</th><th>آخر نشاط</th><th>المسؤول</th></tr></thead><tbody>${rows}</tbody></table>`
    : '<div class="empty-big"><strong>لا يوجد عملاء بعد</strong><span>افتح أي ليد مؤهل واضغط "تحويل إلى عميل".</span><a class="btn" href="#leads">الذهاب إلى الليدات</a></div>'}</div>`;
}
