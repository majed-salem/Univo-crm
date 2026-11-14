import { esc, initials } from '../lib/dom.js';
import { money, moneyShort, ago, fmtDate, fmtDateTime, monthKey, lastMonths, daysBetween } from '../lib/format.js';
import { data, contact, leads, lastActivity, dealLastActivity } from '../state.js';
import { OPEN_STAGES, dealProbability } from '../shared/constants.js';
import { stageLabel } from '../labels.js';
import { barChart } from '../ui/charts.js';
import { leadPill } from '../ui/pills.js';

const amount = (arr) => arr.reduce((s, d) => s + (+d.amount || 0), 0);

function attentionItems() {
  const now = new Date().toISOString();
  const endToday = new Date(); endToday.setHours(23, 59, 59, 999);
  const todayStr = now.slice(0, 10);
  const open = data.deals.filter((d) => OPEN_STAGES.includes(d.stage));
  const items = [];
  const link = (a) => (a.dealId ? ['deal', a.dealId] : a.contactId ? ['contact', a.contactId] : null);
  for (const a of data.activities) {
    if (a.kind !== 'task' || a.done || !a.dueAt) continue;
    const c = contact(a.contactId);
    if (a.dueAt < now) items.push({ tone: 'bad', title: a.text, sub: `مهمة متأخرة · ${fmtDateTime(a.dueAt)}${c ? ` · ${c.name}` : ''}`, open: link(a), order: 0 });
    else if (a.dueAt <= endToday.toISOString()) items.push({ tone: 'warn', title: a.text, sub: `اليوم ${fmtDateTime(a.dueAt).split('، ')[1]}${c ? ` · ${c.name}` : ''}`, open: link(a), order: 1 });
  }
  for (const d of open) if (d.closeDate && d.closeDate < todayStr) items.push({ tone: 'bad', title: d.title, sub: `تجاوزت تاريخ الإغلاق المتوقع ${fmtDate(d.closeDate)}`, open: ['deal', d.id], order: 2 });
  for (const c of leads()) if (c.status === 'new' && daysBetween(c.createdAt, new Date()) >= 1 && !lastActivity(c.id)) items.push({ tone: 'warn', title: c.name, sub: `ليد جديد بدون أي تواصل منذ ${ago(c.createdAt).replace('قبل ', '')}`, open: ['contact', c.id], order: 3 });
  for (const d of open) { const idle = daysBetween(dealLastActivity(d), new Date()); if (idle >= 10) items.push({ tone: 'info', title: d.title, sub: `لا يوجد نشاط منذ ${idle} يوم`, open: ['deal', d.id], order: 4 }); }
  return items.sort((a, b) => a.order - b.order);
}

export function render() {
  if (!data.contacts.length && !data.deals.length) {
    return `<div class="panel"><div class="empty-big"><strong>ابدأ بإضافة أول ليد</strong><span>كل عميل محتمل يصلك من واتساب أو الموقع أو أي قناة، سجّله هنا وتابعه حتى يتحول لصفقة رابحة.</span><button class="btn pri need-edit" data-act="newLead">إضافة ليد</button></div></div>`;
  }
  const now = new Date();
  const mk = monthKey(now), pmk = monthKey(new Date(now.getFullYear(), now.getMonth() - 1, 1));
  const newLeads = data.contacts.filter((c) => monthKey(c.createdAt) === mk).length;
  const prevLeads = data.contacts.filter((c) => monthKey(c.createdAt) === pmk).length;
  const open = data.deals.filter((d) => OPEN_STAGES.includes(d.stage));
  const weighted = open.reduce((s, d) => s + ((+d.amount || 0) * dealProbability(d)) / 100, 0);
  const wonMonth = data.deals.filter((d) => d.stage === 'won' && d.closedAt && monthKey(d.closedAt) === mk);
  const wonPrev = amount(data.deals.filter((d) => d.stage === 'won' && d.closedAt && monthKey(d.closedAt) === pmk));
  const cutoff = Date.now() - 90 * 864e5;
  const closed = data.deals.filter((d) => ['won', 'lost'].includes(d.stage) && d.closedAt && new Date(d.closedAt) >= cutoff);
  const winRate = closed.length ? Math.round((closed.filter((d) => d.stage === 'won').length / closed.length) * 100) : null;
  const delta = (a, b) => { if (!b) return ''; const p = Math.round(((a - b) / b) * 100); return `<span class="${p >= 0 ? 'up' : 'down'}">${p >= 0 ? '▲' : '▼'} ${Math.abs(p)}%</span> عن الشهر الماضي`; };

  const att = attentionItems();
  const attHtml = att.length
    ? att.slice(0, 8).map((x) => `<div class="row" ${x.open ? `data-act="openRecord" data-type="${x.open[0]}" data-id="${x.open[1]}"` : ''}><span class="flag ${x.tone}"></span><div class="grow"><div class="rt">${esc(x.title)}</div><div class="rs">${esc(x.sub)}</div></div></div>`).join('') + (att.length > 8 ? `<div class="rs" style="padding-top:8px">و ${att.length - 8} عناصر أخرى</div>` : '')
    : '<div class="empty">كل شيء تحت السيطرة، لا يوجد ما يحتاج متابعة الآن.</div>';

  const recent = [...data.contacts].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 7);
  const recentHtml = recent.map((c) => `<div class="row" data-act="openRecord" data-type="contact" data-id="${c.id}"><span class="av">${esc(initials(c.name))}</span><div class="grow"><div class="rt">${esc(c.name)}</div><div class="rs">${esc([c.company, c.source].filter(Boolean).join(' · '))}</div></div><div style="display:flex;flex-direction:column;align-items:flex-end;gap:2px">${leadPill(c)}<span class="rs">${ago(c.createdAt)}</span></div></div>`).join('');

  const maxStage = Math.max(1, ...OPEN_STAGES.map((k) => amount(open.filter((d) => d.stage === k))));
  const pipe = OPEN_STAGES.map((k, i) => { const ds = open.filter((d) => d.stage === k); const v = amount(ds); return `<div class="bar-row"><span>${stageLabel(k)} <span class="rs num">(${ds.length})</span></span><div class="bar-track"><div class="bar-fill" style="width:${(v / maxStage) * 100}%;background:var(--c${i + 1})"></div></div><span class="num">${moneyShort(v)}</span></div>`; }).join('');

  return `
  <section class="grid kpis">
    <div class="panel kpi"><span class="l">ليدات جديدة هذا الشهر</span><span class="v num">${newLeads}</span><span class="s">${delta(newLeads, prevLeads) || '&nbsp;'}</span></div>
    <div class="panel kpi"><span class="l">الصفقات المفتوحة</span><span class="v num">${open.length}</span><span class="s num">بقيمة ${money(amount(open))} · مرجّح ${moneyShort(weighted)}</span></div>
    <div class="panel kpi"><span class="l">مبيعات هذا الشهر</span><span class="v num">${moneyShort(amount(wonMonth))}</span><span class="s">${wonMonth.length} صفقة رابحة ${wonPrev ? `· ${delta(amount(wonMonth), wonPrev)}` : ''}</span></div>
    <div class="panel kpi"><span class="l">معدل الفوز (90 يوم)</span><span class="v num">${winRate == null ? '—' : `${winRate}%`}</span><span class="s">${closed.length} صفقة مغلقة</span></div>
  </section>
  <section class="grid two">
    <div class="panel"><div class="panel-h"><h2>يحتاج متابعة</h2><span class="pill ${att.length ? 'bad' : 'good'} num">${att.length}</span></div><div class="panel-b list">${attHtml}</div></div>
    <div class="panel"><div class="panel-h"><h2>آخر العملاء</h2><a class="btn sm" href="#leads">عرض الكل</a></div><div class="panel-b list">${recentHtml}</div></div>
  </section>
  <section class="grid two">
    <div class="panel"><div class="panel-h"><h2>المبيعات الشهرية</h2><span class="rs">آخر 6 أشهر</span></div><div class="panel-b"><div class="chart-box"><canvas id="chSales"></canvas></div></div></div>
    <div class="panel"><div class="panel-h"><h2>خط المبيعات</h2><a class="btn sm" href="#deals">فتح اللوحة</a></div><div class="panel-b bars">${pipe}</div></div>
  </section>`;
}

export function after() {
  const ms = lastMonths(6);
  const vals = ms.map(([k]) => amount(data.deals.filter((d) => d.stage === 'won' && d.closedAt && monthKey(d.closedAt) === k)));
  barChart('chSales', ms.map((m) => m[1]), [{ label: 'المبيعات', data: vals, color: 0 }], { money: true });
}
