// Stand-in for the claude.ai page runtime (db + user capabilities) that keeps everything in this
// browser's localStorage. Used by the GitHub Pages demo and by tests of the page build.
// Several tabs of the same browser act like several people working on one shared page.
const KEY = 'univo-demo-db';

export function readDb() { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; } }
export function writeDb(d) { localStorage.setItem(KEY, JSON.stringify(d)); }
export function resetDb() { localStorage.removeItem(KEY); }

export function installMockRuntime({ people, me }) {
  const listeners = [];
  const emit = () => listeners.forEach((l) => l());
  window.addEventListener('storage', (e) => { if (e.key === KEY) emit(); });
  const snapDoc = (id, data) => ({ id, exists: data !== undefined, data: () => data, metadata: { fromCache: false, hasPendingWrites: false } });
  const db = {
    doc(path) {
      return {
        async get() { return snapDoc(path.split('/').pop(), readDb()[path]); },
        async set(data) { const d = readDb(); d[path] = JSON.parse(JSON.stringify(data)); writeDb(d); setTimeout(emit); },
        async delete() { const d = readDb(); delete d[path]; writeDb(d); setTimeout(emit); },
      };
    },
    collection(col) {
      const depth = col.split('/').length + 1;
      const docs = () => Object.entries(readDb()).filter(([p]) => p.startsWith(`${col}/`) && p.split('/').length === depth).map(([p, v]) => snapDoc(p.split('/').pop(), v));
      return {
        onSnapshot(next) {
          const fire = () => { const d = docs(); next({ docs: d, size: d.length, empty: !d.length, metadata: { fromCache: false } }); };
          listeners.push(fire);
          setTimeout(fire);
          return () => {};
        },
      };
    },
  };
  const profile = (p) => ({ id: p.id, name: p.name, email: p.email, avatarUrl: '', color: '#888', isMe: p.id === me.id, guest: false });
  const user = {
    async me() { return { ...profile(me), isOwner: !!me.owner, canEdit: !!me.owner }; },
    async can() { return true; },
    async profiles(ids) { return Object.fromEntries(ids.map((id) => [id, profile(people.find((p) => p.id === id) || { id, name: '', email: null })])); },
    async search(q) { return people.filter((p) => p.email.includes(q) || p.name.includes(q)).map(profile); },
  };
  window.claude = { use: async (name) => (name === 'db' ? db : name === 'user' ? user : null) };
}
