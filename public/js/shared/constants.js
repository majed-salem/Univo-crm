// Shared by the browser and the server: one source of truth for business vocabulary and permissions.

export const LEAD_STATUSES = [
  { key: 'new', label: 'جديد', tone: 'info' },
  { key: 'contacted', label: 'تم التواصل', tone: 'warn' },
  { key: 'qualified', label: 'مهتم', tone: 'acc' },
  { key: 'unqualified', label: 'غير مهتم', tone: 'bad' },
];

export const DEAL_STAGES = [
  { key: 'qualification', label: 'فرصة جديدة', probability: 10 },
  { key: 'needs', label: 'دراسة الاحتياج', probability: 25 },
  { key: 'proposal', label: 'عرض سعر', probability: 50 },
  { key: 'negotiation', label: 'تفاوض', probability: 75 },
  { key: 'won', label: 'مكسوبة', probability: 100 },
  { key: 'lost', label: 'خاسرة', probability: 0 },
];
export const OPEN_STAGES = ['qualification', 'needs', 'proposal', 'negotiation'];
export const CLOSED_STAGES = ['won', 'lost'];

export const SOURCES = ['واتساب', 'انستقرام', 'سناب شات', 'إكس (تويتر)', 'تيك توك', 'الموقع الإلكتروني', 'اتصال هاتفي', 'إحالة', 'معرض / فعالية', 'أخرى'];
export const LOSS_REASONS = ['السعر مرتفع', 'اختار منافس', 'لا توجد ميزانية', 'لا يوجد رد', 'التوقيت غير مناسب', 'أخرى'];
export const CITIES = ['الرياض', 'جدة', 'مكة المكرمة', 'المدينة المنورة', 'الدمام', 'الخبر', 'الطائف', 'أبها', 'تبوك', 'بريدة'];

export const ACTIVITY_KINDS = [
  { key: 'note', label: 'ملاحظة' },
  { key: 'call', label: 'اتصال' },
  { key: 'whatsapp', label: 'واتساب' },
  { key: 'meeting', label: 'اجتماع' },
  { key: 'email', label: 'بريد' },
  { key: 'task', label: 'مهمة' },
];

export const ROLES = [
  { key: 'admin', label: 'مدير النظام' },
  { key: 'manager', label: 'مدير مبيعات' },
  { key: 'sales', label: 'مندوب مبيعات' },
  { key: 'viewer', label: 'مشاهد' },
];

export const PERMISSIONS = [
  { key: 'viewAll', label: 'يشوف كل العملاء والصفقات', hint: 'بدونها يشوف المسند له فقط' },
  { key: 'edit', label: 'إضافة وتعديل' },
  { key: 'delete', label: 'الحذف' },
  { key: 'assign', label: 'إسناد السجلات لموظفين آخرين' },
  { key: 'reports', label: 'التقارير' },
  { key: 'customReports', label: 'إنشاء تقارير مخصصة' },
  { key: 'whatsapp', label: 'إرسال واتساب' },
  { key: 'manageUsers', label: 'إدارة الموظفين والصلاحيات' },
  { key: 'manageTemplates', label: 'إدارة قوالب واتساب' },
  { key: 'manageWorkspace', label: 'إعدادات المساحة والمسميات' },
];

export const ROLE_PERMISSIONS = {
  admin: { viewAll: true, edit: true, delete: true, assign: true, reports: true, customReports: true, whatsapp: true, manageUsers: true, manageTemplates: true, manageWorkspace: true },
  manager: { viewAll: true, edit: true, delete: true, assign: true, reports: true, customReports: true, whatsapp: true, manageUsers: false, manageTemplates: true },
  sales: { viewAll: false, edit: true, delete: false, assign: false, reports: true, customReports: false, whatsapp: true, manageUsers: false, manageTemplates: false },
  viewer: { viewAll: true, edit: false, delete: false, assign: false, reports: true, customReports: false, whatsapp: false, manageUsers: false, manageTemplates: false },
};

/** Effective permissions: admins always hold everything; others get role defaults plus per-user overrides. */
export function effectivePermissions(role, overrides = {}) {
  const base = ROLE_PERMISSIONS[role] || ROLE_PERMISSIONS.viewer;
  if (role === 'admin') return { ...ROLE_PERMISSIONS.admin };
  const out = {};
  for (const p of PERMISSIONS) out[p.key] = typeof overrides[p.key] === 'boolean' ? overrides[p.key] : !!base[p.key];
  return out;
}

export const NOTIFICATION_TYPES = [
  { key: 'lead_assigned', label: 'إسناد ليد لي', emailDefault: true },
  { key: 'deal_assigned', label: 'إسناد صفقة لي', emailDefault: true },
  { key: 'task_assigned', label: 'إسناد مهمة لي', emailDefault: true },
  { key: 'task_due', label: 'تذكير بموعد مهمة', emailDefault: true },
  { key: 'deal_closed', label: 'إغلاق صفقة (مكسوبة أو خاسرة)', emailDefault: false },
  { key: 'change_request', label: 'طلبات تعديل بيانات الموظفين (للمدراء)', emailDefault: true },
  { key: 'request_decided', label: 'الرد على طلب تعديل بياناتي', emailDefault: true },
];

export const JOB_TITLES = ['قائد فريق (Team Leader)', 'مندوب مبيعات (Sales)', 'ما قبل البيع (Pre-sales)', 'تهيئة العملاء (Onboarding)', 'خدمة العملاء', 'مدير المبيعات', 'تسويق', 'حسابات'];

/**
 * Workspace settings let each business rename stages and statuses and keep its own lists.
 * These helpers fall back to the defaults above when nothing was customised.
 */
export const stageName = (settings, key) => settings?.stageLabels?.[key] || label(DEAL_STAGES, key);
export const statusName = (settings, key) => settings?.statusLabels?.[key] || label(LEAD_STATUSES, key);
export const sourceList = (settings) => (settings?.sources?.length ? settings.sources : SOURCES);
export const lossReasonList = (settings) => (settings?.lossReasons?.length ? settings.lossReasons : LOSS_REASONS);
/** A deal's probability: its own value when set, otherwise the stage default. */
export const dealProbability = (d) => (d?.probability === null || d?.probability === undefined ? stageProbability(d?.stage) : +d.probability);

export function defaultNotifyPrefs() {
  const email = {};
  for (const t of NOTIFICATION_TYPES) email[t.key] = t.emailDefault;
  return { email };
}

export const label = (list, key) => (list.find((x) => x.key === key) || { label: key || '' }).label;
export const stageProbability = (key) => (DEAL_STAGES.find((s) => s.key === key) || { probability: 0 }).probability;
