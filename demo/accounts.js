// Sign-in accounts for the GitHub Pages version: email + password, kept in this browser.
// Passwords are stored only as PBKDF2-SHA256 hashes. Without a server this protects the screen,
// not the data: anyone with access to this browser profile could read its storage.
const KEY = 'univo-accounts';
const ITERATIONS = 150000;
const enc = new TextEncoder();
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));

export const MIN_PASSWORD = 8;
export function checkPassword(pw) {
  if (typeof pw !== 'string' || pw.length < MIN_PASSWORD) throw new Error(`كلمة المرور لازم تكون ${MIN_PASSWORD} أحرف أو أكثر`);
  if (!/[A-Za-z؀-ۿ]/.test(pw) || !/\d/.test(pw)) throw new Error('كلمة المرور لازم تحتوي على حروف وأرقام');
}

export function list() { try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { return []; } }
function save(all) { localStorage.setItem(KEY, JSON.stringify(all)); }
export const find = (id) => list().find((a) => a.id === id);
export const findByEmail = (email) => list().find((a) => a.email === String(email || '').trim().toLowerCase());

async function hash(password, saltB64) {
  const salt = saltB64 ? Uint8Array.from(atob(saltB64), (c) => c.charCodeAt(0)) : crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ITERATIONS }, key, 256);
  return { salt: b64(salt), hash: b64(bits) };
}

function tempPassword() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  let out = '';
  for (let i = 0; i < 12; i++) out += chars[bytes[i] % chars.length] + (i % 4 === 3 && i < 11 ? '-' : '');
  return /\d/.test(out) ? out : `${out.slice(0, -1)}7`;
}

export async function create({ name, email, password, owner = false, mustChange = password === undefined }) {
  const e = String(email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) throw new Error('البريد الإلكتروني غير صحيح');
  if (!String(name || '').trim()) throw new Error('اكتب الاسم');
  if (findByEmail(e)) throw new Error('هذا البريد مسجّل لموظف آخر');
  const pw = password ?? tempPassword();
  if (password !== undefined) checkPassword(pw);
  const id = `acc_${crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36)}`;
  save([...list(), { id, name: String(name).trim(), email: e, owner, mustChange, ...(await hash(pw)), createdAt: new Date().toISOString() }]);
  return { id, tempPassword: password === undefined ? pw : null };
}

export async function verify(email, password) {
  const a = findByEmail(email);
  if (!a) { await hash(String(password || '')); return null; } // same work either way
  const { hash: h } = await hash(String(password || ''), a.salt);
  return h === a.hash ? a : null;
}

export async function setPassword(id, password, { mustChange = false } = {}) {
  checkPassword(password);
  const all = list();
  const a = all.find((x) => x.id === id);
  if (!a) throw new Error('الحساب غير موجود');
  Object.assign(a, await hash(password), { mustChange });
  save(all);
}

export async function changePassword(id, current, next) {
  const a = find(id);
  if (!a || !(await verify(a.email, current))) throw new Error('كلمة المرور الحالية غير صحيحة');
  if (current === next) throw new Error('اختر كلمة مرور مختلفة عن الحالية');
  await setPassword(id, next);
}

export async function reset(id) {
  const pw = tempPassword();
  const all = list();
  const a = all.find((x) => x.id === id);
  if (!a) throw new Error('الحساب غير موجود');
  Object.assign(a, await hash(pw), { mustChange: true });
  save(all);
  return pw;
}
