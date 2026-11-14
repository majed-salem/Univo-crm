export const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];

const z = (n) => String(n).padStart(2, '0');
export const ymd = (d) => `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
/** Value for <input type="datetime-local"> in the viewer's local time. */
export const toLocalInput = (d) => (d ? `${ymd(d)}T${z(d.getHours())}:${z(d.getMinutes())}` : '');
export const today = () => ymd(new Date());

export const money = (n) => `${Math.round(+n || 0).toLocaleString('en-US')} ر.س`;
export function moneyShort(n) {
  n = +n || 0;
  if (n >= 1e6) return `${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1)} مليون`;
  if (n >= 1e3) return `${Math.round(n / 1e3).toLocaleString('en-US')} ألف`;
  return String(Math.round(n));
}

const parse = (s) => (s instanceof Date ? s : new Date(String(s).length === 10 ? `${s}T00:00` : s));

export function fmtDate(s, { year = 'auto' } = {}) {
  if (!s) return '—';
  const d = parse(s);
  if (Number.isNaN(d.getTime())) return '—';
  const showYear = year === true || (year === 'auto' && d.getFullYear() !== new Date().getFullYear());
  return `${d.getDate()} ${MONTHS[d.getMonth()]}${showYear ? ` ${d.getFullYear()}` : ''}`;
}

export function fmtTime(s) {
  const d = parse(s);
  let h = d.getHours();
  const suffix = h < 12 ? 'ص' : 'م';
  h = h % 12 || 12;
  return `${h}:${z(d.getMinutes())} ${suffix}`;
}

export const fmtDateTime = (s, opts) => (s ? `${fmtDate(s, opts)}، ${fmtTime(s)}` : '—');

export function ago(s) {
  if (!s) return '—';
  const m = (Date.now() - new Date(s)) / 6e4;
  if (m < 1) return 'الآن';
  if (m < 60) return `قبل ${Math.round(m)} د`;
  const h = m / 60;
  if (h < 24) return `قبل ${Math.round(h)} س`;
  const d = Math.floor(h / 24);
  if (d === 1) return 'أمس';
  if (d < 30) return `قبل ${d} يوم`;
  return fmtDate(s);
}

export const daysBetween = (a, b) => Math.round((new Date(b) - new Date(a)) / 864e5);
export const monthKey = (s) => { const d = new Date(s); return `${d.getFullYear()}-${z(d.getMonth() + 1)}`; };
export const monthLabel = (key) => `${MONTHS[+key.slice(5, 7) - 1]} ${key.slice(0, 4)}`;
export function lastMonths(n) {
  const out = [];
  const d = new Date();
  for (let i = n - 1; i >= 0; i--) {
    const x = new Date(d.getFullYear(), d.getMonth() - i, 1);
    out.push([`${x.getFullYear()}-${z(x.getMonth() + 1)}`, MONTHS[x.getMonth()]]);
  }
  return out;
}

export const pct = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : '—');
export const sum = (arr, f) => arr.reduce((s, x) => s + (+f(x) || 0), 0);
export function groupBy(arr, f) {
  const m = new Map();
  for (const x of arr) {
    const k = f(x) || 'غير محدد';
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(x);
  }
  return m;
}

/** WhatsApp click-to-chat link; Saudi local numbers (05…) become 9665…. */
export function waLink(phone) {
  let d = String(phone || '').replace(/\D/g, '');
  if (!d) return '';
  if (d.startsWith('00')) d = d.slice(2);
  else if (d.startsWith('05')) d = `966${d.slice(1)}`;
  else if (d.startsWith('5') && d.length === 9) d = `966${d}`;
  return `https://wa.me/${d}`;
}
