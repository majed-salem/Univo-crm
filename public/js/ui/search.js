// Global search: one query (name, company, phone in any format, email, deal title, task text)
// returns everything related, grouped and labelled as lead / customer / deal / task.
import { esc } from '../lib/dom.js';
import { money, fmtDateTime, ago } from '../lib/format.js';
import { data, contact, userName } from '../state.js';
import { stageLabel, statusLabel } from '../labels.js';
import { typeBadge } from './pills.js';

const digits = (s) => String(s || '').replace(/\D/g, '');
/** 0551234567, +966 55 123 4567 and 966551234567 all reduce to the same 9 digits. */
const phoneKey = (s) => digits(s).slice(-9);

function contactMatches(c, q, qd) {
  if ([c.name, c.company, c.email, c.city].join(' ').toLowerCase().includes(q)) return true;
  if (qd.length >= 3) {
    const pd = digits(c.phone);
    return pd.includes(qd) || (qd.length >= 9 && phoneKey(pd) === phoneKey(qd)) || phoneKey(pd).includes(qd.replace(/^0+/, ''));
  }
  return false;
}

export function searchAll(raw) {
  const q = raw.trim().toLowerCase();
  const qd = digits(raw);
  if (!q) return null;
  const contacts = data.contacts.filter((c) => contactMatches(c, q, qd));
  const ids = new Set(contacts.map((c) => c.id));
  const deals = data.deals.filter((d) => ids.has(d.contactId) || String(d.title).toLowerCase().includes(q));
  const dealIds = new Set(deals.map((d) => d.id));
  const acts = data.activities.filter((a) => (a.kind === 'task' && !a.done && (ids.has(a.contactId) || dealIds.has(a.dealId))) || String(a.text).toLowerCase().includes(q));
  return { contacts, deals, acts };
}

export function searchResultsHtml(raw) {
  const r = searchAll(raw);
  if (!r) return '';
  const { contacts, deals, acts } = r;
  if (!contacts.length && !deals.length && !acts.length) return '<div class="empty">لا توجد نتائج</div>';
  const section = (title, n, html) => (n ? `<div class="sr-h">${title}<span class="num">${n}</span></div>${html}` : '');
  const cHtml = contacts.slice(0, 8).map((c) => `<button class="sr" data-act="openRecord" data-type="contact" data-id="${c.id}">
      ${typeBadge(c.type === 'customer' ? 'customer' : 'lead')}
      <span class="grow"><span class="rt">${esc(c.name)}${c.company ? ` <span class="rs">· ${esc(c.company)}</span>` : ''}</span>
      <span class="rs"><span dir="ltr">${esc(c.phone || '')}</span>${c.type !== 'customer' ? ` · ${esc(statusLabel(c.status))}` : ''} · ${esc(userName(c.ownerId) || 'بدون مسؤول')}</span></span></button>`).join('');
  const dHtml = deals.slice(0, 8).map((d) => `<button class="sr" data-act="openRecord" data-type="deal" data-id="${d.id}">
      ${typeBadge('deal')}
      <span class="grow"><span class="rt">${esc(d.title)}</span><span class="rs">${esc(contact(d.contactId)?.name || '')} · <span class="num">${money(d.amount)}</span> · ${esc(stageLabel(d.stage))}</span></span></button>`).join('');
  const aHtml = acts.slice(0, 6).map((a) => `<button class="sr" ${a.contactId ? `data-act="openRecord" data-type="contact" data-id="${a.contactId}"` : 'data-act="goTasks"'}>
      ${typeBadge(a.kind === 'task' ? 'task' : 'activity')}
      <span class="grow"><span class="rt">${esc(a.text)}</span><span class="rs">${esc(contact(a.contactId)?.name || '')}${a.dueAt ? ` · ${fmtDateTime(a.dueAt)}` : ` · ${ago(a.createdAt)}`}</span></span></button>`).join('');
  return section('العملاء والليدات', contacts.length, cHtml) + section('الصفقات', deals.length, dHtml) + section('المهام والنشاطات', acts.length, aHtml);
}
