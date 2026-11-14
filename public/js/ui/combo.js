// Searchable dropdown ("combo box"): a button that opens a list with a search field.
// Used for filters (source, assigned to) and form fields with long lists (customer, employee).
import { $, esc, icon } from '../lib/dom.js';
import { onClick, onInput, onAnyClick } from '../actions.js';

const registry = new Map(); // id -> { options, onPick, placeholder }
let openId = null;

/**
 * combo({ id, value, options: [[value, label]], placeholder, onPick(value) })
 * The current value is kept in a hidden <input id> so forms can read it like any field.
 */
export function combo({ id, value = '', options, placeholder = 'اختر', onPick, cls = '' }) {
  registry.set(id, { options, onPick, placeholder });
  const current = options.find(([v]) => String(v) === String(value));
  return `<div class="cb ${cls}" data-cb="${id}">
    <button type="button" class="cb-btn" data-act="cbToggle" data-id="${id}" aria-haspopup="listbox" aria-expanded="false"><span class="rt">${esc(current ? current[1] : placeholder)}</span>${icon('chev', 14)}</button>
    <input type="hidden" id="${id}" name="${id.replace(/^ff_/, '')}" value="${esc(value)}">
  </div>`;
}

function listHtml(id, q) {
  const { options } = registry.get(id);
  const term = q.trim().toLowerCase();
  const value = document.getElementById(id)?.value ?? '';
  const items = options.filter(([, l]) => !term || String(l).toLowerCase().includes(term));
  return items.length
    ? items.map(([v, l]) => `<button type="button" role="option" class="cb-opt" data-act="cbPick" data-id="${id}" data-v="${esc(v)}" aria-selected="${String(v) === String(value)}">${esc(l)}</button>`).join('')
    : '<div class="empty">ما فيه نتيجة</div>';
}

function close() {
  if (!openId) return;
  const wrap = document.querySelector(`[data-cb="${openId}"]`);
  wrap?.querySelector('.cb-pop')?.remove();
  wrap?.querySelector('.cb-btn')?.setAttribute('aria-expanded', 'false');
  openId = null;
}

function open(id) {
  close();
  const wrap = document.querySelector(`[data-cb="${id}"]`);
  if (!wrap || !registry.has(id)) return;
  openId = id;
  wrap.querySelector('.cb-btn').setAttribute('aria-expanded', 'true');
  wrap.insertAdjacentHTML('beforeend', `<div class="cb-pop"><div class="pk-search">${icon('search', 15)}<input class="cb-q" data-id="${id}" placeholder="ابحث…" autocomplete="off"></div><div class="cb-list" role="listbox">${listHtml(id, '')}</div></div>`);
  const sel = wrap.querySelector('.cb-opt[aria-selected="true"]');
  sel?.scrollIntoView({ block: 'nearest' });
  if (window.matchMedia('(pointer:fine)').matches) wrap.querySelector('.cb-q').focus();
}

onAnyClick((e) => { if (openId && !e.target.closest(`[data-cb="${openId}"]`)) close(); });
onInput((el) => {
  if (!el.classList.contains('cb-q')) return false;
  el.closest('.cb-pop').querySelector('.cb-list').innerHTML = listHtml(el.dataset.id, el.value);
  return true;
});
document.addEventListener('keydown', (e) => {
  if (!e.target.classList?.contains('cb-q')) return;
  if (e.key === 'Enter') { e.preventDefault(); e.target.closest('.cb-pop').querySelector('.cb-opt')?.click(); }
  if (e.key === 'Escape') { e.stopImmediatePropagation(); close(); }
});

onClick({
  cbToggle(el) { if (openId === el.dataset.id) close(); else open(el.dataset.id); },
  cbPick(el) {
    const id = el.dataset.id;
    const entry = registry.get(id);
    const input = document.getElementById(id);
    const label = entry.options.find(([v]) => String(v) === el.dataset.v)?.[1] ?? entry.placeholder;
    if (input) input.value = el.dataset.v;
    const btn = $(`[data-cb="${id}"] .cb-btn .rt`);
    if (btn) btn.textContent = label;
    close();
    entry.onPick?.(el.dataset.v);
  },
});
