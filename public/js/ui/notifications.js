// Notification bell: unread badge, a popover list, and navigation to the related record.
import { esc, icon } from '../lib/dom.js';
import { ago } from '../lib/format.js';
import * as api from '../lib/api.js';
import { data, rerender, reload } from '../state.js';
import { onClick, onAnyClick } from '../actions.js';
import { toast } from './toast.js';

let open = false;

export function bellHtml() {
  return `<div class="menu-wrap" id="bellWrap">
    <button class="iconbtn" data-act="bellToggle" aria-label="الإشعارات" aria-expanded="${open}">${icon('bell', 20)}${data.unread ? `<span class="badge num">${data.unread > 99 ? '99+' : data.unread}</span>` : ''}</button>
    ${open ? popHtml() : ''}
  </div>`;
}

function popHtml() {
  const items = data.notifications;
  return `<div class="nt-pop" role="dialog" aria-label="الإشعارات">
    <div class="nt-head"><b>الإشعارات</b>${data.unread ? '<button class="btn sm" data-act="ntReadAll">تحديد الكل كمقروء</button>' : ''}</div>
    <div class="nt-list">${items.length ? items.map((n) => `<button class="nt-item ${n.read ? '' : 'unread'}" data-act="ntOpen" data-id="${esc(n.id)}"><span class="dot"></span><span class="grow"><span class="rt" style="display:block">${esc(n.title)}</span>${n.body ? `<span class="rs" style="display:block">${esc(n.body)}</span>` : ''}<span class="rs" style="display:block">${ago(n.createdAt)}</span></span></button>`).join('') : '<div class="empty">ما فيه إشعارات</div>'}</div>
  </div>`;
}

export async function refreshNotifications() {
  try {
    const r = await api.get('/notifications');
    const changed = r.unread !== data.unread || r.items[0]?.id !== data.notifications[0]?.id;
    data.notifications = r.items;
    data.unread = r.unread;
    if (changed) rerender();
  } catch { /* offline: try again next poll */ }
}

function navigate(link) {
  if (!link) return;
  const m = link.match(/^#(contact|deal)\/(.+)$/);
  if (m) {
    window.dispatchEvent(new CustomEvent('open-record', { detail: { type: m[1], id: m[2] } }));
  } else location.hash = link;
}

onAnyClick((e) => { if (open && !e.target.closest('#bellWrap')) { open = false; rerender(); } });

onClick({
  async bellToggle() {
    open = !open;
    rerender();
    if (open) await refreshNotifications();
  },
  async ntOpen(el) {
    const n = data.notifications.find((x) => x.id === el.dataset.id);
    open = false;
    if (n && !n.read) {
      n.read = true;
      data.unread = Math.max(0, data.unread - 1);
      api.post('/notifications/read', { ids: [n.id] }).catch(() => {});
    }
    rerender();
    if (!n) return;
    // A notification from another workspace switches to it first.
    if (n.workspaceId && n.workspaceId !== data.workspace?.id && data.workspaces.some((w) => w.id === n.workspaceId)) {
      api.setWorkspaceId(n.workspaceId);
      try { await reload(); } catch (e) { toast(e.message); return; }
    }
    navigate(n.link);
  },
  async ntReadAll() {
    try {
      await api.post('/notifications/read', { all: true });
      data.notifications.forEach((n) => { n.read = true; });
      data.unread = 0;
      rerender();
    } catch (e) { toast(e.message); }
  },
});

export const closeBell = () => { open = false; };
export const bellIsOpen = () => open;
