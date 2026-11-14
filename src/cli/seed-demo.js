// Usage: npm run seed-demo
// Fills an EMPTY database with sample employees and records so the platform can be tried out.
// Refuses to run when contacts already exist, so it can never mix sample rows into real data.
import { config } from '../config.js';
import { openDb } from '../db/index.js';
import { Repo } from '../lib/repo.js';
import { createAuthService } from '../modules/auth/service.js';

const db = openDb(config.dbFile);
if (db.prepare('SELECT COUNT(*) AS n FROM contacts').get().n > 0) {
  console.error('The database already has contacts. Sample data is only added to an empty database.');
  process.exit(1);
}
const auth = createAuthService({ db, config });
const PASSWORD = 'Demo12345';
const user = (name, email, role) => auth.findByEmail(email)?.id || auth.createUser({ name, email, password: PASSWORD, role });
const admin = db.prepare("SELECT id FROM users WHERE role = 'admin' ORDER BY created_at LIMIT 1").get()?.id || user('مدير النظام', 'admin@demo.sa', 'admin');
const noura = user('نورة الحربي', 'noura@demo.sa', 'manager');
const khaled = user('خالد العتيبي', 'khaled@demo.sa', 'sales');
const salman = user('سلمان الشمري', 'salman@demo.sa', 'sales');

const contacts = new Repo(db, 'contacts');
const deals = new Repo(db, 'deals');
const acts = new Repo(db, 'activities', { booleans: ['done'] });
const daysAgo = (d, h = 10) => { const t = new Date(); t.setDate(t.getDate() - d); t.setHours(h, 0, 0, 0); return t.toISOString(); };
const inHours = (h) => new Date(Date.now() + h * 3600e3).toISOString();
const dateIn = (d) => { const t = new Date(); t.setDate(t.getDate() + d); return t.toISOString().slice(0, 10); };

const C = (o) => contacts.insert({ type: 'lead', status: 'new', createdBy: admin, ...o });
const c1 = C({ name: 'سارة القحطاني', company: 'متجر زهور الربيع', phone: '0551234567', city: 'الرياض', source: 'واتساب', ownerId: khaled, createdAt: daysAgo(1) });
const c2 = C({ name: 'فيصل الشهري', company: 'مطاعم الديرة', phone: '0569876543', city: 'جدة', source: 'انستقرام', ownerId: salman, createdAt: daysAgo(3) });
const c3 = C({ name: 'ريم الدوسري', company: 'عيادات بسمة', phone: '0533332211', city: 'الدمام', source: 'الموقع الإلكتروني', status: 'contacted', ownerId: khaled, createdAt: daysAgo(6) });
const c4 = C({ name: 'عبدالله الحربي', company: 'مؤسسة الحربي للمقاولات', phone: '0501112233', city: 'المدينة المنورة', source: 'إحالة', status: 'qualified', ownerId: noura, createdAt: daysAgo(12) });
const c5 = C({ name: 'هند القرني', company: 'أكاديمية رواد', phone: '0587654321', city: 'أبها', source: 'واتساب', status: 'unqualified', ownerId: salman, createdAt: daysAgo(25) });
const c6 = C({ name: 'محمد الغامدي', company: 'شركة البناء الحديث', phone: '0555000111', city: 'الرياض', source: 'الموقع الإلكتروني', type: 'customer', status: 'converted', ownerId: noura, createdAt: daysAgo(80), convertedAt: daysAgo(70) });
const c7 = C({ name: 'لمى الزهراني', company: 'مجموعة لمسة للأزياء', phone: '0566111222', city: 'جدة', source: 'انستقرام', type: 'customer', status: 'converted', ownerId: khaled, createdAt: daysAgo(60), convertedAt: daysAgo(52) });
const c8 = C({ name: 'تركي العنزي', company: 'نقليات الشمال', phone: '0599888777', city: 'تبوك', source: 'اتصال هاتفي', type: 'customer', status: 'converted', ownerId: salman, createdAt: daysAgo(120), convertedAt: daysAgo(110) });

const D = (o) => deals.insert({ createdBy: admin, ...o });
D({ title: 'البناء الحديث — اشتراك سنوي', contactId: c6.id, amount: 48000, stage: 'won', ownerId: noura, createdAt: daysAgo(70), closedAt: daysAgo(55), closeDate: dateIn(-55) });
D({ title: 'لمسة للأزياء — باقة المتاجر', contactId: c7.id, amount: 22000, stage: 'won', ownerId: khaled, createdAt: daysAgo(52), closedAt: daysAgo(20), closeDate: dateIn(-20) });
D({ title: 'نقليات الشمال — نظام تتبع', contactId: c8.id, amount: 65000, stage: 'won', ownerId: salman, createdAt: daysAgo(110), closedAt: daysAgo(4), closeDate: dateIn(-4) });
D({ title: 'نقليات الشمال — توسعة', contactId: c8.id, amount: 30000, stage: 'lost', lossReason: 'السعر مرتفع', ownerId: salman, createdAt: daysAgo(40), closedAt: daysAgo(15), closeDate: dateIn(-15) });
const d5 = D({ title: 'مؤسسة الحربي — باقة الأعمال', contactId: c4.id, amount: 54000, stage: 'negotiation', ownerId: noura, createdAt: daysAgo(10), closeDate: dateIn(8) });
const d6 = D({ title: 'عيادات بسمة — حجز المواعيد', contactId: c3.id, amount: 18500, stage: 'proposal', ownerId: khaled, createdAt: daysAgo(5), closeDate: dateIn(-2) });
D({ title: 'البناء الحديث — مستخدمين إضافيين', contactId: c6.id, amount: 12000, stage: 'needs', ownerId: noura, createdAt: daysAgo(18), closeDate: dateIn(30) });
D({ title: 'لمسة للأزياء — متجر إلكتروني', contactId: c7.id, amount: 27000, stage: 'proposal', ownerId: khaled, createdAt: daysAgo(14), closeDate: dateIn(25) });

const A = (o) => acts.insert({ byId: o.ownerId, ...o });
A({ kind: 'whatsapp', text: 'تواصلت عبر واتساب، طلبت عرض سعر لثلاث عيادات', contactId: c3.id, ownerId: khaled, createdAt: daysAgo(5, 11) });
A({ kind: 'task', text: 'إرسال عرض السعر المعدّل لعيادات بسمة', contactId: c3.id, dealId: d6.id, ownerId: khaled, dueAt: inHours(-20), createdAt: daysAgo(4) });
A({ kind: 'meeting', text: 'اجتماع مع المدير المالي، باقي نقطة الخصم على الدفع السنوي', contactId: c4.id, dealId: d5.id, ownerId: noura, createdAt: daysAgo(2, 13) });
A({ kind: 'task', text: 'متابعة رد عبدالله على الخصم', contactId: c4.id, dealId: d5.id, ownerId: noura, dueAt: inHours(3), createdAt: daysAgo(2) });
A({ kind: 'call', text: 'اتصال تعريفي، مهتمة بالباقة التعليمية', contactId: c5.id, ownerId: salman, createdAt: daysAgo(24) });
A({ kind: 'task', text: 'تجديد عقد نقليات الشمال قبل نهاية السنة', contactId: c8.id, ownerId: salman, dueAt: inHours(24 * 10), createdAt: daysAgo(3) });

const title = db.prepare('UPDATE users SET job_title = ? WHERE id = ?');
title.run('مدير المبيعات', noura);
title.run('مندوب مبيعات (Sales)', khaled);
title.run('ما قبل البيع (Pre-sales)', salman);

console.info('Sample data added.');
console.info(`Sample employees (password ${PASSWORD}): noura@demo.sa (manager), khaled@demo.sa and salman@demo.sa (sales).`);
