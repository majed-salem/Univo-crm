// Minimal stand-in for the claude.ai page runtime (db + user capabilities), for testing the page build in a
// plain browser. Data lives in localStorage so several tabs act like several people on one shared page.
(function () {
  const KEY = 'mock-db';
  const read = () => JSON.parse(localStorage.getItem(KEY) || '{}');
  const write = (d) => localStorage.setItem(KEY, JSON.stringify(d));
  const listeners = [];
  const people = window.MOCK_PEOPLE;
  const me = window.MOCK_ME;
  function emit() { for (const l of listeners) l(); }
  window.addEventListener('storage', (e) => { if (e.key === KEY) emit(); });
  const snapDoc = (id, data) => ({ id, exists: data !== undefined, data: () => data, metadata: { fromCache: false, hasPendingWrites: false } });
  const db = {
    doc(path) {
      return {
        async get() { return snapDoc(path.split('/').pop(), read()[path]); },
        async set(data) { const d = read(); d[path] = JSON.parse(JSON.stringify(data)); write(d); setTimeout(emit); },
        async delete() { const d = read(); delete d[path]; write(d); setTimeout(emit); },
      };
    },
    collection(col) {
      const docs = () => Object.entries(read()).filter(([p]) => p.startsWith(`${col}/`) && p.split('/').length === col.split('/').length + 1).map(([p, v]) => snapDoc(p.split('/').pop(), v));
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
})();
