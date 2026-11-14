// Report definitions. Each report: { id, title, src (exact data source), dateLabel, run(ctx) -> result }
// ctx = { inRange(value), own(record) } so date range and "assigned to" filters apply uniformly.
// result = { sum: [[label, value]], chart: {type, labels, sets, money} | null, cols, rows, foot }
import { data, contact, userName } from '../state.js';
import { OPEN_STAGES, ACTIVITY_KINDS, label, stageProbability, dealProbability } from '../shared/constants.js';
import { stageLabel, statusLabel, statuses, stages, sources } from '../labels.js';
import { money, pct, sum, groupBy, lastMonths, monthKey, monthLabel, fmtDateTime, daysBetween, MONTHS } from '../lib/format.js';

const ownerName = (x) => userName(x.ownerId) || 'بدون مسؤول';
const contacts = (ctx) => data.contacts.filter((c) => ctx.inRange(c.createdAt) && ctx.own(c));

export const BUILTIN_GROUPS = [
  {
    title: 'الليدات',
    items: [
      {
        id: 'funnel', title: 'قمع التحويل', src: 'جهات الاتصال حسب تاريخ الإضافة، والصفقات الرابحة المرتبطة بها',
        run(ctx) {
          const cs = contacts(ctx);
          const contacted = cs.filter((c) => c.type === 'customer' || ['contacted', 'qualified'].includes(c.status));
          const qual = cs.filter((c) => c.type === 'customer' || c.status === 'qualified');
          const cust = cs.filter((c) => c.type === 'customer');
          const won = cs.filter((c) => data.deals.some((d) => d.contactId === c.id && d.stage === 'won'));
          const st = [['ليدات', cs.length], [statusLabel('contacted'), contacted.length], [statusLabel('qualified'), qual.length], ['تحوّل لعميل', cust.length], [`صفقة ${stageLabel('won')}`, won.length]];
          return {
            sum: [['إجمالي الليدات', cs.length], ['نسبة التحويل لعميل', pct(cust.length, cs.length)], ['نسبة الإغلاق بنجاح', pct(won.length, cs.length)]],
            chart: { type: 'hbar', labels: st.map((x) => x[0]), sets: [{ label: 'العدد', data: st.map((x) => x[1]), color: 0 }] },
            cols: ['المرحلة', 'العدد', '% من الليدات', '% من المرحلة السابقة'],
            rows: st.map((x, i) => [x[0], x[1], pct(x[1], cs.length), i ? pct(x[1], st[i - 1][1]) : '—']),
          };
        },
      },
      {
        id: 'leads-source', title: 'الليدات حسب المصدر', src: 'جهات الاتصال مجمّعة حسب "المصدر"، والفترة حسب تاريخ الإضافة',
        run(ctx) {
          const cs = contacts(ctx);
          const g = [...groupBy(cs, (c) => c.source)].sort((a, b) => b[1].length - a[1].length);
          const conv = cs.filter((c) => c.type === 'customer').length;
          return {
            sum: [['إجمالي الليدات', cs.length], ['أعلى مصدر', g[0]?.[0] || '—']],
            chart: { type: 'doughnut', labels: g.map((x) => x[0]), sets: [{ data: g.map((x) => x[1].length) }] },
            cols: ['المصدر', 'الليدات', 'تحوّل لعميل', 'نسبة التحويل', 'المبيعات الرابحة'],
            rows: g.map(([k, v]) => {
              const cu = v.filter((c) => c.type === 'customer').length;
              const ids = new Set(v.map((c) => c.id));
              return [k, v.length, cu, pct(cu, v.length), money(sum(data.deals.filter((d) => d.stage === 'won' && ids.has(d.contactId)), (d) => d.amount))];
            }),
            foot: ['الإجمالي', cs.length, conv, pct(conv, cs.length), ''],
          };
        },
      },
      {
        id: 'leads-status', title: 'الليدات حسب الحالة', src: 'جهات الاتصال مجمّعة حسب "الحالة"، والفترة حسب تاريخ الإضافة',
        run(ctx) {
          const cs = contacts(ctx);
          const rows = [...statuses().map((s) => [s.label, cs.filter((c) => c.type !== 'customer' && c.status === s.key).length]), ['تحوّل لعميل', cs.filter((c) => c.type === 'customer').length]];
          return {
            sum: [['إجمالي الليدات', cs.length]],
            chart: { type: 'bar', labels: rows.map((r) => r[0]), sets: [{ label: 'العدد', data: rows.map((r) => r[1]), color: 1 }] },
            cols: ['الحالة', 'العدد', 'النسبة'], rows: rows.map((r) => [r[0], r[1], pct(r[1], cs.length)]), foot: ['الإجمالي', cs.length, cs.length ? '100%' : ''],
          };
        },
      },
      {
        id: 'leads-owner', title: 'الليدات حسب المسؤول', src: 'جهات الاتصال مجمّعة حسب "المسؤول"، والفترة حسب تاريخ الإضافة',
        run(ctx) {
          const cs = contacts(ctx);
          const g = [...groupBy(cs, ownerName)].sort((a, b) => b[1].length - a[1].length);
          return {
            sum: [['إجمالي الليدات', cs.length], ['عدد المسؤولين', g.length]],
            chart: { type: 'bar', labels: g.map((x) => x[0]), sets: [{ label: 'ليدات', data: g.map((x) => x[1].length), color: 0 }, { label: 'تحوّل لعميل', data: g.map((x) => x[1].filter((c) => c.type === 'customer').length), color: 1 }] },
            cols: ['المسؤول', 'الليدات', 'جديد بدون تواصل', 'تحوّل لعميل', 'نسبة التحويل'],
            rows: g.map(([k, v]) => { const cu = v.filter((c) => c.type === 'customer').length; return [k, v.length, v.filter((c) => c.type !== 'customer' && c.status === 'new').length, cu, pct(cu, v.length)]; }),
          };
        },
      },
      {
        id: 'leads-monthly', title: 'الليدات الجديدة شهرياً', src: 'جهات الاتصال حسب شهر الإضافة، آخر 12 شهر', fixedPeriod: true,
        run(ctx) {
          const ms = lastMonths(12);
          const cs = data.contacts.filter((c) => ctx.own(c) && c.createdAt);
          const v = ms.map(([k]) => cs.filter((c) => monthKey(c.createdAt) === k).length);
          const total = v.reduce((a, b) => a + b, 0);
          return {
            sum: [['خلال 12 شهر', total], ['متوسط شهري', (total / 12).toFixed(1)]],
            chart: { type: 'line', labels: ms.map((m) => m[1]), sets: [{ label: 'ليدات', data: v, color: 0 }] },
            cols: ['الشهر', 'الليدات الجديدة'], rows: ms.map((m, i) => [monthLabel(m[0]), v[i]]),
          };
        },
      },
    ],
  },
  {
    title: 'الصفقات والمبيعات',
    items: [
      {
        id: 'pipeline', title: 'خط المبيعات حسب المرحلة', src: 'الصفقات المفتوحة، القيمة المرجّحة = القيمة × احتمالية المرحلة، والفترة حسب تاريخ الإنشاء',
        run(ctx) {
          const ds = data.deals.filter((d) => OPEN_STAGES.includes(d.stage) && ctx.inRange(d.createdAt) && ctx.own(d));
          const rows = OPEN_STAGES.map((k) => { const v = ds.filter((d) => d.stage === k); const a = sum(v, (d) => d.amount); const w = sum(v, (d) => ((+d.amount || 0) * dealProbability(d)) / 100); return [stageLabel(k), v.length, a, stageProbability(k), w]; });
          const weighted = sum(rows, (r) => r[4]);
          return {
            sum: [['صفقات مفتوحة', ds.length], ['القيمة', money(sum(ds, (d) => d.amount))], ['القيمة المرجّحة', money(weighted)]],
            chart: { type: 'bar', labels: rows.map((r) => r[0]), sets: [{ label: 'القيمة', data: rows.map((r) => r[2]), color: 0 }, { label: 'المرجّحة', data: rows.map((r) => r[4]), color: 1 }], money: true },
            cols: ['المرحلة', 'العدد', 'القيمة', 'الاحتمالية الافتراضية', 'القيمة المرجّحة'],
            rows: rows.map((r) => [r[0], r[1], money(r[2]), `${r[3]}%`, money(r[4])]),
            foot: ['الإجمالي', ds.length, money(sum(ds, (d) => d.amount)), '', money(weighted)],
          };
        },
      },
      {
        id: 'sales-monthly', title: 'المبيعات الشهرية', src: 'الصفقات الرابحة حسب شهر الإغلاق، آخر 12 شهر', fixedPeriod: true,
        run(ctx) {
          const ms = lastMonths(12);
          const w = data.deals.filter((d) => d.stage === 'won' && d.closedAt && ctx.own(d));
          const rows = ms.map(([k]) => { const v = w.filter((d) => monthKey(d.closedAt) === k); return [monthLabel(k), v.length, sum(v, (d) => d.amount)]; });
          const total = sum(rows, (r) => r[2]);
          return {
            sum: [['مبيعات 12 شهر', money(total)], ['متوسط شهري', money(total / 12)], ['عدد الصفقات', sum(rows, (r) => r[1])]],
            chart: { type: 'bar', labels: ms.map((m) => m[1]), sets: [{ label: 'المبيعات', data: rows.map((r) => r[2]), color: 0 }], money: true },
            cols: ['الشهر', 'صفقات رابحة', 'المبيعات', 'متوسط الصفقة'],
            rows: rows.map((r) => [r[0], r[1], money(r[2]), r[1] ? money(r[2] / r[1]) : '—']),
            foot: ['الإجمالي', sum(rows, (r) => r[1]), money(total), ''],
          };
        },
      },
      {
        id: 'won-lost', title: 'الرابحة مقابل الخاسرة', src: 'الصفقات المغلقة، والفترة حسب تاريخ الإغلاق',
        run(ctx) {
          const cl = data.deals.filter((d) => ['won', 'lost'].includes(d.stage) && ctx.inRange(d.closedAt) && ctx.own(d));
          const w = cl.filter((d) => d.stage === 'won'), l = cl.filter((d) => d.stage === 'lost');
          const avg = (a) => (a.length ? money(sum(a, (d) => d.amount) / a.length) : '—');
          return {
            sum: [['معدل الفوز', pct(w.length, cl.length)], ['المبيعات', money(sum(w, (d) => d.amount))], ['قيمة الخسارة', money(sum(l, (d) => d.amount))]],
            chart: { type: 'doughnut', labels: ['رابحة', 'خاسرة'], sets: [{ data: [w.length, l.length], colors: ['--good', '--bad'] }] },
            cols: ['النتيجة', 'العدد', 'القيمة', 'متوسط الصفقة'],
            rows: [['رابحة', w.length, money(sum(w, (d) => d.amount)), avg(w)], ['خاسرة', l.length, money(sum(l, (d) => d.amount)), avg(l)]],
            foot: ['الإجمالي', cl.length, money(sum(cl, (d) => d.amount)), ''],
          };
        },
      },
      {
        id: 'owner-perf', title: 'أداء فريق المبيعات', src: 'كل الصفقات حسب "المسؤول"، الفترة حسب تاريخ الإنشاء، ودورة البيع من الإنشاء إلى الإغلاق',
        run(ctx) {
          const ds = data.deals.filter((d) => ctx.inRange(d.createdAt) && ctx.own(d));
          const rows = [...groupBy(ds, ownerName)].map(([k, v]) => {
            const w = v.filter((d) => d.stage === 'won'), l = v.filter((d) => d.stage === 'lost'), o = v.filter((d) => OPEN_STAGES.includes(d.stage));
            const cyc = w.filter((d) => d.closedAt);
            return [k, o.length, sum(o, (d) => d.amount), w.length, sum(w, (d) => d.amount), pct(w.length, w.length + l.length), cyc.length ? `${Math.round(sum(cyc, (d) => daysBetween(d.createdAt, d.closedAt)) / cyc.length)} يوم` : '—'];
          }).sort((a, b) => b[4] - a[4]);
          return {
            sum: [['أعلى مبيعات', rows[0]?.[0] || '—']],
            chart: { type: 'bar', labels: rows.map((r) => r[0]), sets: [{ label: 'المبيعات الرابحة', data: rows.map((r) => r[4]), color: 0 }, { label: 'المفتوحة', data: rows.map((r) => r[2]), color: 2 }], money: true },
            cols: ['المسؤول', 'مفتوحة', 'قيمة المفتوحة', 'رابحة', 'المبيعات', 'معدل الفوز', 'متوسط دورة البيع'],
            rows: rows.map((r) => [r[0], r[1], money(r[2]), r[3], money(r[4]), r[5], r[6]]),
          };
        },
      },
      {
        id: 'forecast', title: 'توقعات الإيرادات', src: 'الصفقات المفتوحة حسب "تاريخ الإغلاق المتوقع"، الأشهر الستة القادمة', fixedPeriod: true,
        run(ctx) {
          const ds = data.deals.filter((d) => OPEN_STAGES.includes(d.stage) && ctx.own(d));
          const now = new Date();
          const todayStr = now.toISOString().slice(0, 10);
          const ms = Array.from({ length: 6 }, (_, i) => { const x = new Date(now.getFullYear(), now.getMonth() + i, 1); return [`${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}`, MONTHS[x.getMonth()]]; });
          const late = ds.filter((d) => d.closeDate && d.closeDate < todayStr);
          const rows = [['متأخرة', late], ...ms.map(([k, l]) => [l, ds.filter((d) => d.closeDate && d.closeDate >= todayStr && d.closeDate.slice(0, 7) === k)])]
            .map(([l, v]) => [l, v.length, sum(v, (d) => d.amount), sum(v, (d) => ((+d.amount || 0) * dealProbability(d)) / 100)]);
          return {
            sum: [['المتوقع المرجّح (6 أشهر)', money(sum(rows.slice(1), (r) => r[3]))], ['صفقات متأخرة', late.length]],
            chart: { type: 'bar', labels: rows.map((r) => r[0]), sets: [{ label: 'القيمة', data: rows.map((r) => r[2]), color: 5 }, { label: 'المرجّحة', data: rows.map((r) => r[3]), color: 0 }], money: true },
            cols: ['الشهر', 'الصفقات', 'القيمة', 'القيمة المرجّحة'], rows: rows.map((r) => [r[0], r[1], money(r[2]), money(r[3])]),
          };
        },
      },
      {
        id: 'loss', title: 'أسباب خسارة الصفقات', src: 'الصفقات الخاسرة حسب "سبب الخسارة"، والفترة حسب تاريخ الإغلاق',
        run(ctx) {
          const l = data.deals.filter((d) => d.stage === 'lost' && ctx.inRange(d.closedAt) && ctx.own(d));
          const g = [...groupBy(l, (d) => d.lossReason)].sort((a, b) => b[1].length - a[1].length);
          return {
            sum: [['صفقات خاسرة', l.length], ['القيمة', money(sum(l, (d) => d.amount))]],
            chart: { type: 'hbar', labels: g.map((x) => x[0]), sets: [{ label: 'العدد', data: g.map((x) => x[1].length), color: 3 }] },
            cols: ['السبب', 'العدد', 'القيمة', 'النسبة'], rows: g.map(([k, v]) => [k, v.length, money(sum(v, (d) => d.amount)), pct(v.length, l.length)]),
          };
        },
      },
      {
        id: 'deals-source', title: 'المبيعات حسب مصدر العميل', src: 'الصفقات الرابحة حسب "المصدر" في بطاقة العميل، والفترة حسب تاريخ الإغلاق',
        run(ctx) {
          const w = data.deals.filter((d) => d.stage === 'won' && ctx.inRange(d.closedAt) && ctx.own(d));
          const total = sum(w, (d) => d.amount);
          const g = [...groupBy(w, (d) => contact(d.contactId)?.source)].sort((a, b) => sum(b[1], (d) => d.amount) - sum(a[1], (d) => d.amount));
          return {
            sum: [['المبيعات', money(total)]],
            chart: { type: 'doughnut', labels: g.map((x) => x[0]), sets: [{ data: g.map((x) => sum(x[1], (d) => d.amount)) }], money: true },
            cols: ['المصدر', 'صفقات رابحة', 'المبيعات', 'الحصة'], rows: g.map(([k, v]) => [k, v.length, money(sum(v, (d) => d.amount)), pct(sum(v, (d) => d.amount), total)]),
          };
        },
      },
    ],
  },
  {
    title: 'النشاطات',
    items: [
      {
        id: 'acts', title: 'النشاطات حسب النوع', src: 'سجل التواصل والمهام حسب نوع النشاط وتاريخ تسجيله',
        run(ctx) {
          const a = data.activities.filter((x) => ctx.inRange(x.createdAt) && ctx.own(x));
          const rows = ACTIVITY_KINDS.map((k) => [k.label, a.filter((x) => x.kind === k.key).length]);
          return {
            sum: [['إجمالي النشاطات', a.length]],
            chart: { type: 'bar', labels: rows.map((r) => r[0]), sets: [{ label: 'العدد', data: rows.map((r) => r[1]), color: 4 }] },
            cols: ['النوع', 'العدد', 'النسبة'], rows: rows.map((r) => [r[0], r[1], pct(r[1], a.length)]),
          };
        },
      },
      {
        id: 'overdue', title: 'المهام المتأخرة', src: 'المهام غير المنجزة اللي موعدها قبل الآن', fixedPeriod: true,
        run(ctx) {
          const now = new Date().toISOString();
          const a = data.activities.filter((x) => x.kind === 'task' && !x.done && x.dueAt && x.dueAt < now && ctx.own(x)).sort((p, q) => p.dueAt.localeCompare(q.dueAt));
          return {
            sum: [['مهام متأخرة', a.length]], chart: null,
            cols: ['المهمة', 'العميل', 'المسؤول', 'الموعد', 'التأخير'],
            rows: a.map((x) => [x.text, contact(x.contactId)?.name || '—', ownerName(x), fmtDateTime(x.dueAt), `${daysBetween(x.dueAt, now)} يوم`]),
          };
        },
      },
    ],
  },
];

// ---------- custom reports (built by users; stored on the server) ----------
// config: { src, group, metrics[], stages[], statuses[], sources[], owners[], dateField, chart }
// Empty filter lists mean "all". Older single-choice configs (metric, status, source) still load.

export const CUSTOM = {
  sources: [['deals', 'الصفقات'], ['leads', 'الليدات (غير المحوّلة)'], ['customers', 'العملاء'], ['contacts', 'كل جهات الاتصال'], ['activities', 'النشاطات والمهام']],
  groups: {
    contacts: [['source', 'المصدر'], ['status', 'الحالة'], ['owner', 'المسؤول'], ['city', 'المدينة'], ['createdMonth', 'شهر الإضافة'], ['createdDay', 'يوم الإضافة']],
    deals: [['stage', 'المرحلة'], ['owner', 'المسؤول'], ['contactSource', 'مصدر العميل'], ['lossReason', 'سبب الخسارة'], ['city', 'مدينة العميل'], ['createdMonth', 'شهر الإنشاء'], ['closedMonth', 'شهر الإغلاق'], ['closeMonth', 'شهر الإغلاق المتوقع']],
    activities: [['kind', 'نوع النشاط'], ['owner', 'المسؤول'], ['createdMonth', 'الشهر'], ['done', 'حالة المهمة']],
  },
  metrics: [['count', 'العدد'], ['sum', 'مجموع القيمة'], ['avg', 'متوسط القيمة'], ['weighted', 'القيمة المرجّحة'], ['max', 'أعلى قيمة']],
  dateFields: [['createdAt', 'تاريخ الإنشاء'], ['closedAt', 'تاريخ الإغلاق'], ['closeDate', 'تاريخ الإغلاق المتوقع']],
  charts: [['bar', 'أعمدة'], ['hbar', 'أعمدة أفقية'], ['doughnut', 'دائري'], ['line', 'خطي'], ['none', 'جدول فقط']],
};
const pick = (list, key) => (list.find((x) => x[0] === key) || [key, key])[1];
export const customKind = (src) => (src === 'deals' ? 'deals' : src === 'activities' ? 'activities' : 'contacts');

/** Upgrades older single-choice configs to the multi-choice shape. */
export function normalizeConfig(cfg = {}) {
  const c = { src: 'deals', group: 'stage', chart: 'bar', dateField: 'createdAt', ...cfg };
  c.metrics = Array.isArray(cfg.metrics) && cfg.metrics.length ? cfg.metrics : [cfg.metric || 'count'];
  c.stages = Array.isArray(cfg.stages) ? cfg.stages : cfg.status === 'open' ? [...OPEN_STAGES] : cfg.status && cfg.status !== 'all' ? [cfg.status] : [];
  c.sources = Array.isArray(cfg.sources) ? cfg.sources : cfg.source && cfg.source !== 'all' ? [cfg.source] : [];
  c.statuses = Array.isArray(cfg.statuses) ? cfg.statuses : [];
  c.owners = Array.isArray(cfg.owners) ? cfg.owners : [];
  const kind = customKind(c.src);
  if (kind !== 'deals') { c.metrics = ['count']; c.stages = []; c.dateField = 'createdAt'; }
  if (kind !== 'contacts') c.statuses = [];
  if (!CUSTOM.groups[kind].some((g) => g[0] === c.group)) c.group = CUSTOM.groups[kind][0][0];
  return c;
}

export function describeCustom(raw) {
  const cfg = normalizeConfig(raw);
  const kind = customKind(cfg.src);
  const list = (arr, f) => arr.map(f).join('، ');
  const parts = [`يسحب من: ${pick(CUSTOM.sources, cfg.src)}`];
  if (cfg.stages.length) parts.push(`المراحل: ${list(cfg.stages, stageLabel)}`);
  if (cfg.statuses.length) parts.push(`الحالات: ${list(cfg.statuses, statusLabel)}`);
  if (cfg.sources.length) parts.push(`المصادر: ${cfg.sources.join('، ')}`);
  if (cfg.owners.length) parts.push(`المسؤولين: ${list(cfg.owners, (id) => data.users.find((u) => u.id === id)?.name || '—')}`);
  parts.push(`مجمّع حسب: ${pick(CUSTOM.groups[kind], cfg.group)}`);
  parts.push(`المقاييس: ${list(cfg.metrics, (m) => pick(CUSTOM.metrics, m))}`);
  parts.push(`الفترة حسب: ${pick(CUSTOM.dateFields, cfg.dateField)}`);
  return parts.join(' · ');
}

function groupKey(g, kind, x) {
  const c = kind === 'contacts' ? x : contact(x.contactId) || {};
  switch (g) {
    case 'source': return x.source;
    case 'contactSource': return c.source;
    case 'city': return c.city;
    case 'status': return x.type === 'customer' ? 'تحوّل لعميل' : statusLabel(x.status || 'new');
    case 'owner': return ownerName(x);
    case 'stage': return stageLabel(x.stage);
    case 'lossReason': return x.lossReason;
    case 'createdMonth': return x.createdAt ? monthKey(x.createdAt) : '';
    case 'createdDay': return x.createdAt ? new Date(x.createdAt).toISOString().slice(0, 10) : '';
    case 'closedMonth': return x.closedAt ? monthKey(x.closedAt) : '';
    case 'closeMonth': return x.closeDate ? x.closeDate.slice(0, 7) : '';
    case 'kind': return label(ACTIVITY_KINDS, x.kind);
    case 'done': return x.kind !== 'task' ? 'ليست مهمة' : x.done ? 'منجزة' : 'مفتوحة';
    default: return '';
  }
}

const metricValue = (m, a) => {
  switch (m) {
    case 'count': return a.length;
    case 'sum': return sum(a, (d) => d.amount);
    case 'avg': return a.length ? sum(a, (d) => d.amount) / a.length : 0;
    case 'weighted': return sum(a, (d) => ((+d.amount || 0) * dealProbability(d)) / 100);
    case 'max': return a.reduce((mx, d) => Math.max(mx, +d.amount || 0), 0);
    default: return 0;
  }
};

export function runCustom(raw, ctx) {
  const cfg = normalizeConfig(raw);
  const kind = customKind(cfg.src);
  let rows = kind === 'deals' ? data.deals : kind === 'activities' ? data.activities : data.contacts;
  if (cfg.src === 'leads') rows = rows.filter((c) => c.type !== 'customer');
  if (cfg.src === 'customers') rows = rows.filter((c) => c.type === 'customer');
  if (cfg.stages.length) rows = rows.filter((d) => cfg.stages.includes(d.stage));
  if (cfg.statuses.length) rows = rows.filter((c) => cfg.statuses.includes(c.type === 'customer' ? 'converted' : c.status));
  if (cfg.group === 'lossReason') rows = rows.filter((d) => d.stage === 'lost');
  if (cfg.sources.length) rows = rows.filter((x) => cfg.sources.includes(kind === 'contacts' ? x.source : contact(x.contactId)?.source));
  if (cfg.owners.length) rows = rows.filter((x) => cfg.owners.includes(x.ownerId));
  rows = rows.filter((x) => ctx.inRange(x[cfg.dateField]) && ctx.own(x));

  const isMonth = /Month$|Day$/.test(cfg.group);
  const groups = [...groupBy(rows, (x) => groupKey(cfg.group, kind, x))].map(([k, a]) => [k, a, cfg.metrics.map((m) => metricValue(m, a))]);
  if (isMonth) groups.sort((a, b) => String(a[0]).localeCompare(String(b[0]))); else groups.sort((a, b) => b[2][0] - a[2][0]);
  const lab = (k) => (/^\d{4}-\d{2}$/.test(k) ? monthLabel(k) : /^\d{4}-\d{2}-\d{2}$/.test(k) ? fmtDateTime(`${k}T12:00`).split('،')[0] : k);
  const fmt = (m, v) => (m === 'count' ? v : money(v));
  const totals = cfg.metrics.map((m) => metricValue(m, rows));
  // The chart shows every chosen metric that shares the first metric's unit (counts or riyals).
  const unitMoney = cfg.metrics[0] !== 'count';
  const charted = cfg.metrics.map((m, i) => [m, i]).filter(([m]) => (m !== 'count') === unitMoney);
  return {
    sum: [['عدد السجلات', rows.length], ...cfg.metrics.filter((m) => m !== 'count').map((m) => [pick(CUSTOM.metrics, m), money(metricValue(m, rows))])],
    chart: cfg.chart === 'none' || !groups.length ? null : {
      type: cfg.chart, labels: groups.map((x) => lab(x[0])), money: unitMoney,
      sets: (cfg.chart === 'doughnut' ? charted.slice(0, 1) : charted).map(([m, i], n) => ({ label: pick(CUSTOM.metrics, m), data: groups.map((x) => Math.round(x[2][i])), color: n })),
    },
    cols: [pick(CUSTOM.groups[kind], cfg.group), ...cfg.metrics.map((m) => pick(CUSTOM.metrics, m)), 'النسبة'],
    rows: groups.map((x) => [lab(x[0]), ...cfg.metrics.map((m, i) => fmt(m, x[2][i])), pct(x[1].length, rows.length)]),
    foot: ['الإجمالي', ...cfg.metrics.map((m, i) => (m === 'avg' || m === 'max' ? '' : fmt(m, totals[i]))), rows.length ? '100%' : ''],
  };
}

export { stages, statuses, sources };
