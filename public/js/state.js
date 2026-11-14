// Two kinds of state:
//  - `data`: what the server returned for the signed-in user (records, team, preferences)
//  - `ui`:   what is on screen (route, open drawer, filters). Filters persist per browser.
import * as api from './lib/api.js';

export const data = {
  ready: false, me: null,
  workspace: null, workspaces: [], members: [],
  contacts: [], deals: [], activities: [], users: [], templates: [], reportDefs: [], favorites: [], unread: 0,
  notifications: [],
};

const FILTER_KEY = 'amali-filters-v1';
const defaults = {
  leadQ: '', leadSt: 'all', leadSrc: 'all', leadOwner: 'all',
  dealQ: '', dealOwner: 'all', custQ: '', taskTab: 'open', setTab: 'account',
  report: 'funnel', rOwner: 'all',
  ranges: { leads: { preset: 'all' }, deals: { preset: 'all' }, tasks: { preset: 'all' }, reports: { preset: 'all' } },
};
function loadFilters() {
  try { return { ...defaults, ...JSON.parse(localStorage.getItem(FILTER_KEY) || '{}') }; } catch { return { ...defaults }; }
}
export const ui = {
  route: 'dashboard', drawer: null, F: loadFilters(),
  picker: { open: false, q: '', scroll: 0 },
  rangeOpen: null,
};
export function saveFilters() {
  try { localStorage.setItem(FILTER_KEY, JSON.stringify(ui.F)); } catch { /* storage unavailable */ }
}

let renderer = () => {};
let scheduled = false;
export const setRenderer = (fn) => { renderer = fn; };
/** Batches re-renders into one per animation frame. */
export function rerender() {
  if (scheduled) return;
  scheduled = true;
  requestAnimationFrame(() => { scheduled = false; renderer(); });
}

export async function reload() {
  const d = await api.get('/data');
  Object.assign(data, d, { ready: true });
  if (d.workspace) api.setWorkspaceId(d.workspace.id);
  rerender();
}

export const can = (perm) => !!data.me?.perms?.[perm];

// ---- lookups and derived lists ----
export const contact = (id) => data.contacts.find((c) => c.id === id);
export const deal = (id) => data.deals.find((d) => d.id === id);
export const user = (id) => data.users.find((u) => u.id === id);
export const userName = (id) => (id ? user(id)?.name || 'موظف سابق' : '');
/** Active employees who can work in the current workspace (for "assigned to" pickers). */
export const activeUsers = () => data.users.filter((u) => u.active && data.members.includes(u.id));
export const leads = () => data.contacts.filter((c) => c.type !== 'customer');
export const customers = () => data.contacts.filter((c) => c.type === 'customer');
export function lastActivity(contactId) {
  let t = null;
  for (const a of data.activities) if (a.contactId === contactId && (!t || a.createdAt > t)) t = a.createdAt;
  return t;
}
export function dealLastActivity(d) {
  let t = d.updatedAt || d.createdAt;
  for (const a of data.activities) if (a.dealId === d.id && a.createdAt > t) t = a.createdAt;
  return t;
}
export const ownerNames = () => [...new Set(activeUsers().map((u) => u.name))].sort((a, b) => a.localeCompare(b, 'ar'));

/** Photo or initials for an employee. */
export function avatar(u, size = 34) {
  const name = u?.name || '؟';
  const style = `width:${size}px;height:${size}px;font-size:${Math.round(size * 0.38)}px`;
  const src = u?.avatarUrl || (u?.avatarVersion ? `/api/users/${encodeURIComponent(u.id)}/avatar?v=${encodeURIComponent(u.avatarVersion)}` : '');
  if (src) return `<img class="av" style="${style};object-fit:cover" src="${src.replace(/"/g, '&quot;')}" alt="">`;
  const ini = name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('');
  return `<span class="av" style="${style}">${ini.replace(/[<>&"]/g, '')}</span>`;
}
