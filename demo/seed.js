// Sample people and records for the GitHub Pages demo (dates are relative to today).
export const PEOPLE = [
  { id: 'u_admin', name: 'ماجد سالم', email: 'majed@univo.demo', owner: true, label: 'مدير النظام' },
  { id: 'u_noura', name: 'نورة الحربي', email: 'noura@univo.demo', label: 'مدير مبيعات' },
  { id: 'u_khaled', name: 'خالد العتيبي', email: 'khaled@univo.demo', label: 'مندوب مبيعات' },
  { id: 'u_salman', name: 'سلمان الشمري', email: 'salman@univo.demo', label: 'ما قبل البيع' },
];

const day = 864e5;
const ago = (d, h = 10) => { const t = new Date(Date.now() - d * day); t.setHours(h, 0, 0, 0); return t.toISOString(); };
const inHours = (h) => new Date(Date.now() + h * 3600e3).toISOString();
const dateIn = (d) => new Date(Date.now() + d * day).toISOString().slice(0, 10);
const WS = 'ws-default';

/** Returns the demo database as { "collection/id": data }. */
export function seedDemo() {
  const db = {};
  const add = (col, id, data) => { db[`${col}/${id}`] = { workspaceId: WS, ...data }; };
  db[`workspaces/${WS}`] = { name: 'متجر Univo', settings: {}, createdAt: ago(200) };
  db['team/u_admin'] = { role: 'admin', isOwner: true, active: true, permissions: {}, jobTitle: 'المدير العام', workspaceIds: [WS], createdAt: ago(200) };
  db['team/u_noura'] = { role: 'manager', active: true, permissions: {}, jobTitle: 'قائد فريق (Team Leader)', workspaceIds: [WS], createdAt: ago(150) };
  db['team/u_khaled'] = { role: 'sales', active: true, permissions: {}, jobTitle: 'مندوب مبيعات (Sales)', workspaceIds: [WS], createdAt: ago(120) };
  db['team/u_salman'] = { role: 'sales', active: true, permissions: {}, jobTitle: 'ما قبل البيع (Pre-sales)', workspaceIds: [WS], createdAt: ago(90) };

  add('templates', 't1', { name: 'ترحيب بعميل جديد', body: 'هلا {الاسم}، معك {الموظف} من فريق المبيعات. شكراً لتواصلك معنا، كيف أقدر أخدمك؟', createdAt: ago(100) });
  add('templates', 't2', { name: 'متابعة عرض السعر', body: 'مساء الخير {الاسم}، حبيت أتابع معك بخصوص عرض السعر ({الصفقة}) بقيمة {المبلغ}. هل عندك أي استفسار؟', createdAt: ago(100) });

  const C = (id, o) => add('contacts', id, { type: 'lead', status: 'new', createdBy: 'u_admin', updatedAt: o.createdAt, ...o });
  C('c1', { name: 'سارة القحطاني', company: 'متجر زهور الربيع', phone: '0551234567', city: 'الرياض', source: 'واتساب', ownerId: 'u_khaled', createdAt: ago(1) });
  C('c2', { name: 'فيصل الشهري', company: 'مطاعم الديرة', phone: '0569876543', city: 'جدة', source: 'انستقرام', ownerId: 'u_salman', createdAt: ago(3) });
  C('c3', { name: 'ريم الدوسري', company: 'عيادات بسمة', phone: '0533332211', city: 'الدمام', source: 'الموقع الإلكتروني', status: 'contacted', ownerId: 'u_khaled', createdAt: ago(6) });
  C('c4', { name: 'عبدالله الحربي', company: 'مؤسسة الحربي للمقاولات', phone: '0501112233', city: 'المدينة المنورة', source: 'إحالة', status: 'qualified', ownerId: 'u_noura', createdAt: ago(12) });
  C('c5', { name: 'هند القرني', company: 'أكاديمية رواد', phone: '0587654321', city: 'أبها', source: 'واتساب', status: 'unqualified', ownerId: 'u_salman', createdAt: ago(25) });
  C('c6', { name: 'محمد الغامدي', company: 'شركة البناء الحديث', phone: '0555000111', city: 'الرياض', source: 'الموقع الإلكتروني', type: 'customer', status: 'converted', ownerId: 'u_noura', createdAt: ago(80), convertedAt: ago(70) });
  C('c7', { name: 'لمى الزهراني', company: 'مجموعة لمسة للأزياء', phone: '0566111222', city: 'جدة', source: 'انستقرام', type: 'customer', status: 'converted', ownerId: 'u_khaled', createdAt: ago(60), convertedAt: ago(52) });
  C('c8', { name: 'تركي العنزي', company: 'نقليات الشمال', phone: '0599888777', city: 'تبوك', source: 'اتصال هاتفي', type: 'customer', status: 'converted', ownerId: 'u_salman', createdAt: ago(120), convertedAt: ago(110) });

  const D = (id, o) => add('deals', id, { createdBy: 'u_admin', updatedAt: o.createdAt, ...o });
  D('d1', { title: 'البناء الحديث — اشتراك سنوي', contactId: 'c6', amount: 48000, stage: 'won', ownerId: 'u_noura', createdAt: ago(70), closedAt: ago(55), closeDate: dateIn(-55) });
  D('d2', { title: 'لمسة للأزياء — باقة المتاجر', contactId: 'c7', amount: 22000, stage: 'won', ownerId: 'u_khaled', createdAt: ago(52), closedAt: ago(20), closeDate: dateIn(-20) });
  D('d3', { title: 'نقليات الشمال — نظام تتبع', contactId: 'c8', amount: 65000, stage: 'won', ownerId: 'u_salman', createdAt: ago(110), closedAt: ago(4), closeDate: dateIn(-4) });
  D('d4', { title: 'نقليات الشمال — توسعة', contactId: 'c8', amount: 30000, stage: 'lost', lossReason: 'السعر مرتفع', ownerId: 'u_salman', createdAt: ago(40), closedAt: ago(15), closeDate: dateIn(-15) });
  D('d5', { title: 'مؤسسة الحربي — باقة الأعمال', contactId: 'c4', amount: 54000, stage: 'negotiation', ownerId: 'u_noura', createdAt: ago(10), closeDate: dateIn(8) });
  D('d6', { title: 'عيادات بسمة — حجز المواعيد', contactId: 'c3', amount: 18500, stage: 'proposal', ownerId: 'u_khaled', createdAt: ago(5), closeDate: dateIn(-2) });
  D('d7', { title: 'لمسة للأزياء — متجر إلكتروني', contactId: 'c7', amount: 27000, stage: 'proposal', ownerId: 'u_khaled', createdAt: ago(14), closeDate: dateIn(25) });

  const A = (id, o) => add('activities', id, { byId: o.ownerId, done: false, ...o });
  A('a1', { kind: 'whatsapp', text: 'تواصلت عبر واتساب، طلبت عرض سعر لثلاث عيادات', contactId: 'c3', ownerId: 'u_khaled', createdAt: ago(5, 11) });
  A('a2', { kind: 'task', text: 'إرسال عرض السعر المعدّل لعيادات بسمة', contactId: 'c3', dealId: 'd6', ownerId: 'u_khaled', dueAt: inHours(-20), createdAt: ago(4) });
  A('a3', { kind: 'meeting', text: 'اجتماع مع المدير المالي، باقي نقطة الخصم على الدفع السنوي', contactId: 'c4', dealId: 'd5', ownerId: 'u_noura', createdAt: ago(2, 13) });
  A('a4', { kind: 'task', text: 'متابعة رد عبدالله على الخصم', contactId: 'c4', dealId: 'd5', ownerId: 'u_noura', dueAt: inHours(3), createdAt: ago(2) });
  A('a5', { kind: 'task', text: 'تجديد عقد نقليات الشمال قبل نهاية السنة', contactId: 'c8', ownerId: 'u_salman', dueAt: inHours(240), createdAt: ago(3) });
  return db;
}
