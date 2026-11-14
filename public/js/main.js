// Entry point: authentication flow, app shell, routing, global search and periodic refresh.
import { $, esc, icon, initials, preserve } from './lib/dom.js';
import * as api from './lib/api.js';
import { ui, data, can, reload, setRenderer, rerender, saveFilters } from './state.js';
import { ROLES, label } from './shared/constants.js';
import { installDelegation, onClick, onInput, onAnyClick } from './actions.js';
import { destroyCharts } from './ui/charts.js';
import { bellHtml, refreshNotifications } from './ui/notifications.js';
import { openDrawer, closeDrawer, refreshDrawer } from './ui/drawer.js';
import { contactForm, dealForm, taskForm } from './ui/records.js';
import { closeModal, modalOpen } from './ui/modal.js';
import { leadPill, dealPill } from './ui/pills.js';
import { showLogin, showReset, showChangeTemp } from './views/auth.js';
import * as dashboard from './views/dashboard.js';
import * as leadsView from './views/leads.js';
import * as dealsView from './views/deals.js';
import * as customersView from './views/customers.js';
import * as tasksView from './views/tasks.js';
import * as reportsView from './views/reports.js';
import * as settingsView from './views/settings.js';

const ROUTES = [
  { key: 'dashboard', title: 'لوحة التحكم', view: dashboard },
  { key: 'leads', title: 'الليدات', view: leadsView },
  { key: 'deals', title: 'الصفقات', view: dealsView },
  { key: 'customers', title: 'العملاء', view: customersView },
  { key: 'tasks', title: 'المهام', view: tasksView },
  { key: 'reports', title: 'التقارير', view: reportsView, perm: 'reports' },
  { key: 'settings', title: 'الإعدادات', view: settingsView },
];
const allowedRoutes = () => ROUTES.filter((r) => !r.perm || can(r.perm));
const root = $('#root');
let pollTimer = null;

// ---------- auth flow ----------
async function boot(message) {
  clearInterval(pollTimer);
  const url = new URL(location.href);
  if (url.pathname === '/reset-password' && url.searchParams.get('token')) {
    showReset(root, url.searchParams.get('token'), { onDone: (msg) => showLogin(root, { onSuccess: afterLogin, message: msg }) });
    return;
  }
  try {
    const { user } = await api.get('/auth/me');
    if (!user) { showLogin(root, { onSuccess: afterLogin, message }); return; }
    if (user.mustChangePassword) { showChangeTemp(root, { onDone: () => boot() }); return; }
    await startApp();
  } catch (e) {
    if (e.status === 401 || e.status === 403) showLogin(root, { onSuccess: afterLogin, message });
    else root.innerHTML = `<div class="loading">${esc(e.message)}</div>`;
  }
}
const afterLogin = (r) => (r.mustChangePassword ? showChangeTemp(root, { onDone: () => boot() }) : boot());

api.setUnauthorizedHandler((err) => {
  closeModal();
  ui.drawer = null;
  if (err.code === 'must_change_password') showChangeTemp(root, { onDone: () => boot() });
  else boot('انتهت الجلسة، سجّل دخولك مرة ثانية.');
});

// ---------- shell ----------
function shell() {
  root.innerHTML = `<div class="app" id="app">
    <aside class="rail">
      <div class="brand"><span class="brand-mark">${icon('whatsapp')}</span>عملائي</div>
      <nav class="nav" id="nav" aria-label="القائمة"></nav>
      <div class="rail-foot" id="railFoot"></div>
    </aside>
    <div class="main">
      <header class="top"><div class="top-in">
        <h1 id="pageTitle"></h1>
        <div class="search">${icon('search', 16)}<input id="gSearch" type="search" placeholder="ابحث باسم العميل، الجوال، الشركة أو الصفقة" autocomplete="off" aria-label="بحث"><div class="results" id="gResults" hidden></div></div>
        <div id="bellSlot"></div>
        <div class="menu-wrap need-edit">
          <button class="btn pri" data-act="newMenu" aria-haspopup="true">${icon('plus', 16)}إضافة</button>
          <div class="menu" id="newMenu" hidden><button data-act="newLead">ليد جديد</button><button data-act="newDeal">صفقة جديدة</button><button data-act="newTask">مهمة جديدة</button></div>
        </div>
      </div></header>
      <main class="view" id="view"></main>
    </div>
    <nav class="bottomnav" id="bottomnav" aria-label="القائمة"></nav>
    <div id="overlay"></div>
    <div id="modalRoot"></div>
  </div>`;
}

function render() {
  if (!data.ready || !$('#view')) return;
  const app = $('#app');
  app.classList.toggle('no-edit', !can('edit'));
  app.classList.toggle('no-delete', !can('delete'));
  app.classList.toggle('no-wa', !can('whatsapp'));
  app.classList.toggle('no-cr', !can('customReports'));
  const routes = allowedRoutes();
  const route = routes.find((r) => r.key === ui.route) || routes[0];
  const overdue = data.activities.filter((a) => a.kind === 'task' && !a.done && a.dueAt && a.dueAt < new Date().toISOString()).length;
  const counts = { leads: data.contacts.filter((c) => c.type !== 'customer' && c.status === 'new').length, deals: data.deals.filter((d) => !['won', 'lost'].includes(d.stage)).length, tasks: overdue };
  $('#nav').innerHTML = routes.map((r) => `<a href="#${r.key}" ${r === route ? 'aria-current="page"' : ''}>${icon(r.key)}${r.title}${counts[r.key] ? `<span class="cnt num">${counts[r.key]}</span>` : ''}</a>`).join('');
  $('#bottomnav').innerHTML = routes.map((r) => `<a href="#${r.key}" ${r === route ? 'aria-current="page"' : ''}>${icon(r.key, 20)}${r.title}</a>`).join('');
  $('#pageTitle').textContent = route.title;
  $('#railFoot').innerHTML = `<div class="me"><span class="av">${esc(initials(data.me.name))}</span><div style="min-width:0"><div class="rt">${esc(data.me.name)}</div><div class="rs">${label(ROLES, data.me.role)}</div></div><button class="iconbtn" data-act="logout" aria-label="تسجيل الخروج" title="تسجيل الخروج">${icon('logout')}</button></div>`;
  $('#bellSlot').innerHTML = bellHtml();

  route.view.beforeRender?.();
  destroyCharts();
  const view = $('#view');
  preserve(view, () => { view.innerHTML = route.view.render(); });
  route.view.after?.();
  refreshDrawer();
}
setRenderer(render);

async function startApp() {
  root.innerHTML = '<div class="loading">جارٍ التحميل…</div>';
  await reload();
  shell();
  routeFromHash();
  await refreshNotifications();
  rerender();
  pollTimer = setInterval(() => { if (!document.hidden) { reload().catch(() => {}); refreshNotifications(); } }, 30000);
}

// ---------- routing ----------
function routeFromHash() {
  const h = location.hash.slice(1);
  const record = h.match(/^(contact|deal)\/(.+)$/);
  if (record) {
    if (!data.ready) return;
    openDrawer(record[1], record[2]);
    return;
  }
  ui.route = ROUTES.some((r) => r.key === h) ? h : 'dashboard';
  if (ui.drawer) closeDrawer();
  rerender();
  window.scrollTo(0, 0);
}
window.addEventListener('hashchange', routeFromHash);
document.addEventListener('visibilitychange', () => { if (!document.hidden && data.ready) { reload().catch(() => {}); refreshNotifications(); } });

// ---------- global actions ----------
onAnyClick((e) => {
  if (!e.target.closest('.menu-wrap')) { const m = $('#newMenu'); if (m) m.hidden = true; }
  if (!e.target.closest('.search')) { const r = $('#gResults'); if (r) r.hidden = true; }
});

onClick({
  newMenu() { const m = $('#newMenu'); m.hidden = !m.hidden; },
  newLead() { $('#newMenu').hidden = true; contactForm(null, { onCreated: (c) => openDrawer('contact', c.id) }); },
  newDeal() { $('#newMenu').hidden = true; dealForm(null, {}, { onCreated: (d) => openDrawer('deal', d.id) }); },
  newTask() { $('#newMenu').hidden = true; taskForm(); },
  setF(el) { ui.F[el.dataset.k] = el.dataset.v; saveFilters(); rerender(); },
  async logout() {
    try { await api.post('/auth/logout'); } catch { /* already signed out */ }
    clearInterval(pollTimer);
    Object.assign(data, { ready: false, me: null });
    ui.drawer = null;
    showLogin(root, { onSuccess: afterLogin, message: 'تم تسجيل الخروج.' });
  },
});

onInput((el) => {
  if (el.dataset.f) { ui.F[el.dataset.f] = el.value; saveFilters(); rerender(); return true; }
  if (el.id === 'gSearch') {
    const q = el.value.trim().toLowerCase();
    const box = $('#gResults');
    if (!q) { box.hidden = true; return true; }
    const cs = data.contacts.filter((c) => [c.name, c.company, c.phone, c.email].join(' ').toLowerCase().includes(q)).slice(0, 6);
    const ds = data.deals.filter((d) => String(d.title).toLowerCase().includes(q)).slice(0, 4);
    box.innerHTML = cs.map((c) => `<button data-act="openRecord" data-type="contact" data-id="${c.id}"><span>${esc(c.name)} <span class="rs">${esc(c.company || '')}</span></span>${leadPill(c)}</button>`).join('')
      + ds.map((d) => `<button data-act="openRecord" data-type="deal" data-id="${d.id}"><span>${esc(d.title)}</span>${dealPill(d)}</button>`).join('')
      || '<div class="empty">لا توجد نتائج</div>';
    box.hidden = false;
    return true;
  }
  return false;
});
// <select data-f> fires "change" in some browsers without "input".
document.addEventListener('change', (e) => { if (e.target.dataset?.f && e.target.tagName === 'SELECT') { ui.F[e.target.dataset.f] = e.target.value; saveFilters(); rerender(); } });

document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (modalOpen()) closeModal();
  else if (ui.drawer) closeDrawer();
});
document.addEventListener('click', (e) => { if (e.target.closest('#gResults [data-act]')) { $('#gResults').hidden = true; $('#gSearch').value = ''; } });

installDelegation();
boot();
