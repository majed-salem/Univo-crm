// Date ranges for filters and quick due-time picks. Pure functions (no DOM) so they are easy to test.
import { fmtDateTime } from './format.js';

const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const endOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, d.getHours(), d.getMinutes());
const startOfWeek = (d) => addDays(startOfDay(d), -d.getDay()); // week starts on Sunday (Saudi work week)

/** Ready-made filter periods. Each returns [from, to] as Dates. */
export const RANGE_PRESETS = [
  { key: 'all', label: 'كل الفترات', get: () => [null, null] },
  { key: 'today', label: 'اليوم', get: (n) => [startOfDay(n), endOfDay(n)] },
  { key: 'yesterday', label: 'أمس', get: (n) => [startOfDay(addDays(n, -1)), endOfDay(addDays(n, -1))] },
  { key: 'last24h', label: 'آخر 24 ساعة', get: (n) => [new Date(n.getTime() - 864e5), n] },
  { key: 'thisWeek', label: 'هذا الأسبوع', get: (n) => [startOfWeek(n), endOfDay(addDays(startOfWeek(n), 6))] },
  { key: 'lastWeek', label: 'الأسبوع الماضي', get: (n) => [addDays(startOfWeek(n), -7), endOfDay(addDays(startOfWeek(n), -1))] },
  { key: 'last7', label: 'آخر 7 أيام', get: (n) => [startOfDay(addDays(n, -6)), endOfDay(n)] },
  { key: 'thisMonth', label: 'هذا الشهر', get: (n) => [new Date(n.getFullYear(), n.getMonth(), 1), endOfDay(new Date(n.getFullYear(), n.getMonth() + 1, 0))] },
  { key: 'lastMonth', label: 'الشهر الماضي', get: (n) => [new Date(n.getFullYear(), n.getMonth() - 1, 1), endOfDay(new Date(n.getFullYear(), n.getMonth(), 0))] },
  { key: 'last30', label: 'آخر 30 يوم', get: (n) => [startOfDay(addDays(n, -29)), endOfDay(n)] },
  { key: 'last90', label: 'آخر 90 يوم', get: (n) => [startOfDay(addDays(n, -89)), endOfDay(n)] },
  { key: 'thisQuarter', label: 'هذا الربع', get: (n) => { const q = Math.floor(n.getMonth() / 3) * 3; return [new Date(n.getFullYear(), q, 1), endOfDay(new Date(n.getFullYear(), q + 3, 0))]; } },
  { key: 'thisYear', label: 'هذه السنة', get: (n) => [new Date(n.getFullYear(), 0, 1), endOfDay(new Date(n.getFullYear(), 11, 31))] },
  { key: 'lastYear', label: 'السنة الماضية', get: (n) => [new Date(n.getFullYear() - 1, 0, 1), endOfDay(new Date(n.getFullYear() - 1, 11, 31))] },
];

/**
 * A range value is one of:
 *   { preset: 'thisMonth' }                       built-in period
 *   { preset: 'custom', from: ISO, to: ISO }      chosen dates and times
 *   { preset: 'saved', id, name, from, to }       a period the user saved with a name
 */
export function resolveRange(range, now = new Date()) {
  if (!range || range.preset === 'all') return { from: null, to: null };
  if (range.preset === 'custom' || range.preset === 'saved') {
    return { from: range.from ? new Date(range.from) : null, to: range.to ? new Date(range.to) : null };
  }
  const p = RANGE_PRESETS.find((x) => x.key === range.preset) || RANGE_PRESETS[0];
  const [from, to] = p.get(now);
  return { from, to };
}

export function rangeLabel(range) {
  if (!range || range.preset === 'all') return 'كل الفترات';
  if (range.preset === 'saved') return range.name;
  if (range.preset === 'custom') {
    const { from, to } = resolveRange(range);
    if (from && to) return `${fmtDateTime(from)} ← ${fmtDateTime(to)}`;
    if (from) return `من ${fmtDateTime(from)}`;
    if (to) return `حتى ${fmtDateTime(to)}`;
    return 'كل الفترات';
  }
  return (RANGE_PRESETS.find((x) => x.key === range.preset) || RANGE_PRESETS[0]).label;
}

/** Exact span of a range, for showing beside its name. */
export function rangeSpan(range, now = new Date()) {
  const { from, to } = resolveRange(range, now);
  if (!from && !to) return '';
  return `${from ? fmtDateTime(from, { year: true }) : '…'} ← ${to ? fmtDateTime(to, { year: true }) : '…'}`;
}

/** Predicate for ISO timestamps / YYYY-MM-DD dates against a resolved range. */
export function inRange(value, resolved) {
  if (!resolved.from && !resolved.to) return true;
  if (!value) return false;
  const t = new Date(String(value).length === 10 ? `${value}T12:00` : value).getTime();
  if (resolved.from && t < resolved.from.getTime()) return false;
  if (resolved.to && t > resolved.to.getTime()) return false;
  return true;
}

const at = (d, h, m = 0) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, m);

/** Quick choices for a task's due time. */
export const DUE_PRESETS = [
  { key: 'in1h', label: 'بعد ساعة', get: (n) => { const d = new Date(n.getTime() + 3600e3); d.setMinutes(Math.ceil(d.getMinutes() / 5) * 5, 0, 0); return d; } },
  { key: 'today17', label: 'اليوم 5 م', get: (n) => at(n, 17), hideIf: (n) => n.getHours() >= 17 },
  { key: 'tomorrow9', label: 'بكرة 9 ص', get: (n) => at(addDays(n, 1), 9) },
  { key: 'tomorrow13', label: 'بكرة 1 م', get: (n) => at(addDays(n, 1), 13) },
  { key: 'in3days', label: 'بعد 3 أيام 9 ص', get: (n) => at(addDays(n, 3), 9) },
  { key: 'nextWeek', label: 'الأحد الجاي 9 ص', get: (n) => at(addDays(startOfWeek(n), 7), 9) },
];
export const duePresets = (now = new Date()) => DUE_PRESETS.filter((p) => !p.hideIf?.(now));
