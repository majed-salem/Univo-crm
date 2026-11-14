// End-to-end tests in a real browser (Playwright + Chromium).
// Run: npm run test:e2e   (needs Playwright and Chromium installed: npx playwright install chromium)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { startTestServer } from './helpers.js';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const PW = 'Passw0rd!x';
let srv, browser, ids;

before(async () => {
  srv = await startTestServer();
  ids = {
    admin: srv.createUser({ name: 'ماجد', email: 'admin@e2e.sa', password: PW, role: 'admin' }),
    sales: srv.createUser({ name: 'خالد', email: 'sales@e2e.sa', password: PW, role: 'sales' }),
  };
  browser = await chromium.launch();
});
after(async () => { await browser?.close(); await srv?.close(); });

async function newPage(viewport = { width: 1280, height: 860 }) {
  const page = await browser.newPage({ viewport });
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/fonts\.g|ERR_TUNNEL|ERR_NAME|net::/.test(m.text())) page.errors.push(m.text()); });
  return page;
}
/** Opens a searchable dropdown, types to filter, and picks the first match. */
async function pickCombo(page, id, text) {
  await page.click(`[data-cb="${id}"] .cb-btn`);
  await page.fill(`[data-cb="${id}"] .cb-q`, text);
  await page.click(`[data-cb="${id}"] .cb-opt`);
}
async function login(page, email, password = PW) {
  await page.goto(srv.base);
  await page.fill('[name=email]', email);
  await page.fill('[name=password]', password);
  await page.click('#loginForm button[type=submit]');
}

test('wrong password shows an error, right password opens the dashboard', async () => {
  const page = await newPage();
  await login(page, 'admin@e2e.sa', 'wrong-pass1');
  await page.waitForSelector('#loginForm .err:not(:empty)');
  assert.match(await page.textContent('#loginForm .err'), /غير صحيحة/);
  await page.fill('[name=password]', PW);
  await page.click('#loginForm button[type=submit]');
  await page.waitForSelector('.empty-big');
  assert.equal(await page.textContent('#pageTitle'), 'لوحة التحكم');
  assert.deepEqual(page.errors.filter((e) => !e.includes('401')), [], 'only the deliberate wrong-password 401');
  await page.close();
});

test('admin adds a lead assigned to a rep; the rep gets a notification', async () => {
  const page = await newPage();
  await login(page, 'admin@e2e.sa');
  await page.waitForSelector('#view');
  await page.click('[data-act=newMenu]');
  await page.click('[data-act=newLead]');
  await page.fill('#ff_name', 'شركة الاختبار');
  await page.fill('#ff_phone', '0551112222');
  await pickCombo(page, 'ff_source', 'واتساب');
  await pickCombo(page, 'ff_ownerId', 'خالد');
  await page.click('#formSubmit');
  await page.waitForSelector('.drawer h2:has-text("شركة الاختبار")');

  // Log a task with a quick due-time chip.
  await page.click('[data-act=composerKind][data-v=task]');
  await page.fill('#cText', 'اتصال متابعة');
  await page.click('[data-act=duePick][data-preset=tomorrow9]');
  const due = await page.inputValue('#cDue');
  assert.match(due, /T09:00$/);
  await page.click('[data-act=addActivity]');
  await page.waitForSelector('.tl-bubble:has-text("اتصال متابعة")');
  assert.deepEqual(page.errors, []);
  await page.close();

  const rep = await newPage();
  await login(rep, 'sales@e2e.sa');
  await rep.waitForSelector('.badge');
  await rep.click('[data-act=bellToggle]');
  await rep.waitForSelector('.nt-item:has-text("شركة الاختبار")');
  await rep.click('.nt-item:has-text("تم إسناد")');
  await rep.waitForSelector('.drawer h2:has-text("شركة الاختبار")');
  assert.deepEqual(rep.errors, []);
  await rep.close();
});

test('a rep cannot see other reps’ records or the employees screen', async () => {
  await (await fetch(srv.base)).text();
  srv.ctx.repos.contacts.insert({ type: 'lead', status: 'new', name: 'عميل سري', ownerId: ids.admin });
  const page = await newPage();
  await login(page, 'sales@e2e.sa');
  await page.waitForSelector('.nav');
  await page.evaluate(() => { location.hash = 'leads'; });
  await page.waitForSelector('table');
  const names = await page.$$eval('tbody td.name', (els) => els.map((e) => e.textContent));
  assert.ok(names.includes('شركة الاختبار'));
  assert.ok(!names.includes('عميل سري'));
  await page.evaluate(() => { location.hash = 'settings'; });
  await page.waitForFunction(() => document.querySelector('#pageTitle')?.textContent === 'الإعدادات');
  const tabs = await page.$$eval('.tabs button', (els) => els.map((e) => e.textContent));
  assert.deepEqual(tabs, ['ملفي']);
  await page.close();
});

test('date range: presets filter the list, custom ranges can be saved by name', async () => {
  const old = new Date(Date.now() - 40 * 864e5).toISOString();
  srv.ctx.repos.contacts.insert({ type: 'lead', status: 'new', name: 'ليد قديم', ownerId: ids.admin, createdAt: old });
  const page = await newPage();
  await login(page, 'admin@e2e.sa');
  await page.waitForSelector('.nav');
  await page.evaluate(() => { location.hash = 'leads'; });
  await page.waitForSelector('tbody');
  assert.ok((await page.textContent('tbody')).includes('ليد قديم'));

  await page.click('.dr-btn');
  await page.click('[data-act=drPreset][data-v=last7]');
  await page.waitForFunction(() => document.querySelector('.dr-btn').textContent.includes('آخر 7 أيام'));
  assert.ok(!(await page.textContent('#view')).includes('ليد قديم'));

  await page.click('.dr-btn');
  await page.fill('#dr_from_leads', '2020-01-01T08:00');
  await page.fill('#dr_to_leads', '2030-12-31T17:30');
  await page.fill('#dr_name_leads', 'كل شي');
  await page.click('[data-act=drSave]');
  await page.waitForFunction(() => document.querySelector('.dr-btn').textContent.includes('كل شي'));
  assert.ok((await page.textContent('tbody')).includes('ليد قديم'));
  await page.reload();
  await page.waitForSelector('.dr-btn');
  assert.ok((await page.textContent('.dr-btn')).includes('كل شي'), 'saved range survives reload');
  assert.deepEqual(page.errors, []);
  await page.close();
});

test('reports: search the picker, star a report, it shows in the favourites bar', async () => {
  const page = await newPage();
  await login(page, 'admin@e2e.sa');
  await page.waitForSelector('.nav');
  await page.evaluate(() => { location.hash = 'reports'; });
  await page.click('.rep-btn');
  await page.fill('#repQ', 'خسارة');
  const results = await page.$$eval('#pkList .pk-name', (els) => els.map((e) => e.textContent));
  assert.deepEqual(results, ['أسباب خسارة الصفقات']);
  await page.click('#pkList .pk-star');
  await page.press('#repQ', 'Enter');
  await page.waitForSelector('.fav-bar .chip:has-text("أسباب خسارة الصفقات")');
  assert.equal((await page.textContent('.rep-btn .rt')).trim(), 'أسباب خسارة الصفقات');
  assert.deepEqual(page.errors, []);
  await page.close();
});

test('admin adds an employee; the employee must change the temporary password', async () => {
  const page = await newPage();
  await login(page, 'admin@e2e.sa');
  await page.waitForSelector('.nav');
  await page.evaluate(() => { location.hash = 'settings'; });
  await page.click('[data-act=setF][data-v=team]');
  await page.click('[data-act=addUser]');
  await page.fill('#u_name', 'فهد');
  await page.fill('#u_email', 'fahad@e2e.sa');
  await page.selectOption('#u_role', 'viewer');
  assert.equal(await page.isChecked('[data-perm=edit]'), false, 'viewer defaults applied');
  await page.check('[data-perm=whatsapp]');
  await page.click('#userForm button[type=submit]');
  await page.waitForSelector('#tempPw');
  const temp = (await page.textContent('#tempPw')).trim();
  await srv.ctx.notifier.flush();
  assert.ok(srv.mailer.outbox.some((m) => m.to === 'fahad@e2e.sa' && m.text.includes(temp)), 'credentials emailed');
  await page.close();

  const f = await newPage();
  await login(f, 'fahad@e2e.sa', temp);
  await f.waitForSelector('#tempForm');
  await f.fill('[name=current]', temp);
  await f.fill('[name=p1]', 'Fahad2026x');
  await f.fill('[name=p2]', 'Fahad2026x');
  await f.click('#tempForm button[type=submit]');
  await f.waitForSelector('.nav');
  assert.ok(await f.$eval('#app', (el) => el.classList.contains('no-edit')), 'viewer cannot add');
  assert.equal(await f.isVisible('[data-act=newMenu]'), false);
  assert.deepEqual(f.errors, []);
  await f.close();
});

test('forgot password: emailed link sets a new password', async () => {
  srv.createUser({ name: 'سارة', email: 'sara@e2e.sa', password: PW, role: 'sales' });
  const page = await newPage();
  await page.goto(srv.base);
  await page.click('#toForgot');
  await page.fill('#forgotForm [name=email]', 'sara@e2e.sa');
  await page.click('#forgotForm button[type=submit]');
  await page.waitForSelector('.ok-msg');
  await new Promise((r) => setTimeout(r, 50));
  const mail = srv.mailer.outbox.find((m) => m.to === 'sara@e2e.sa');
  const link = mail.text.match(/(http\S+reset-password\S+)/)[1];
  await page.goto(link);
  await page.fill('[name=p1]', 'Sara2026xx');
  await page.fill('[name=p2]', 'Sara2026xx');
  await page.click('#resetForm button[type=submit]');
  await page.waitForSelector('.ok-msg');
  await page.fill('[name=email]', 'sara@e2e.sa');
  await page.fill('[name=password]', 'Sara2026xx');
  await page.click('#loginForm button[type=submit]');
  await page.waitForSelector('.nav');
  await page.close();
});

test('phone width: no sideways scrolling, bottom navigation shown', async () => {
  const page = await newPage({ width: 390, height: 844 });
  await login(page, 'admin@e2e.sa');
  await page.waitForSelector('.bottomnav');
  for (const r of ['dashboard', 'leads', 'deals', 'tasks', 'reports', 'settings']) {
    await page.evaluate((h) => { location.hash = h; }, r);
    await page.waitForTimeout(150);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    assert.equal(overflow, false, `page ${r} scrolls sideways`);
  }
  assert.deepEqual(page.errors, []);
  await page.close();
});

test('logout returns to the sign-in screen and the session is gone', async () => {
  const page = await newPage();
  await login(page, 'admin@e2e.sa');
  await page.waitForSelector('.me-btn.at-rail');
  await page.click('.me-btn.at-rail');
  await page.click('.pf [data-act=logout]');
  await page.waitForSelector('#loginForm');
  await page.reload();
  await page.waitForSelector('#loginForm');
  await page.close();
});

test('search by phone in any format shows the lead, its deal and its tasks, labelled', async () => {
  const c = srv.ctx.repos.contacts.insert({ type: 'lead', status: 'new', name: 'منصور البحث', phone: '0559998877', ownerId: ids.admin });
  srv.ctx.repos.deals.insert({ title: 'صفقة منصور', contactId: c.id, amount: 5000, stage: 'proposal', ownerId: ids.admin });
  srv.ctx.repos.activities.insert({ kind: 'task', text: 'اتصال بمنصور', contactId: c.id, ownerId: ids.admin, byId: ids.admin, dueAt: new Date(Date.now() + 864e5).toISOString() });
  const page = await newPage();
  await login(page, 'admin@e2e.sa');
  await page.waitForSelector('.nav');
  await page.fill('#gSearch', '+966 55 999 8877');
  await page.waitForSelector('#gResults .sr');
  const text = await page.textContent('#gResults');
  for (const s of ['منصور البحث', 'صفقة منصور', 'اتصال بمنصور', 'ليد', 'صفقة', 'مهمة']) assert.ok(text.includes(s), `missing ${s}`);
  await page.click('#gResults .sr:has-text("صفقة منصور")');
  await page.waitForSelector('.drawer h2:has-text("صفقة منصور")');
  assert.deepEqual(page.errors, []);
  await page.close();
});

test('record panel: expand to full screen and edit values in place', async () => {
  const page = await newPage();
  await login(page, 'admin@e2e.sa');
  await page.waitForSelector('.nav');
  await page.fill('#gSearch', 'صفقة منصور');
  await page.click('#gResults .sr:has-text("صفقة منصور")');
  await page.waitForSelector('.drawer');
  await page.click('[data-act=toggleFull]');
  assert.ok(await page.$eval('.drawer', (el) => el.classList.contains('full')));
  await page.click('.ie[data-field=amount]');
  await page.fill('#ieInput', '7500');
  await page.press('#ieInput', 'Enter');
  await page.waitForSelector('.ie[data-field=amount]:has-text("7,500")');
  await page.click('.ie[data-field=probability]');
  await page.fill('#ieInput', '90');
  await page.press('#ieInput', 'Enter');
  await page.waitForSelector('.ie[data-field=probability]:has-text("90%")');
  await page.click('.ie[data-field=createdAt]');
  await page.fill('#ieInput', '2026-01-02T09:15');
  await page.click('[data-act=ieSave]');
  await page.waitForSelector('.ie[data-field=createdAt]:has-text("2 يناير")');
  await page.click('[data-act=toggleFull]');
  assert.deepEqual(page.errors, []);
  await page.close();
});

test('custom report: multiple choices with a live preview before saving', async () => {
  const page = await newPage();
  await login(page, 'admin@e2e.sa');
  await page.waitForSelector('.nav');
  await page.evaluate(() => { location.hash = 'reports'; });
  await page.click('.rep-btn');
  await page.click('[data-act=customNew]');
  await page.waitForSelector('#crPreview table');
  await page.click('[data-act=crChip][data-k=group][data-v=owner]');
  await page.click('[data-act=crChip][data-k=metrics][data-v=weighted]');
  await page.waitForFunction(() => document.querySelector('#crPreview thead').textContent.includes('القيمة المرجّحة'));
  assert.ok((await page.textContent('#crPreview thead')).includes('المسؤول'));
  await page.fill('#cr_name', 'المرجّح حسب المسؤول');
  await page.click('[data-act=customSave]');
  await page.waitForFunction(() => document.querySelector('.rep-btn .rt').textContent.includes('المرجّح حسب المسؤول'));
  await page.click('[data-act=srcToggle]');
  assert.ok((await page.textContent('.src-pop')).includes('يسحب من'));
  assert.deepEqual(page.errors, []);
  await page.close();
});

test('templates: insert customer fields with buttons', async () => {
  const page = await newPage();
  await login(page, 'admin@e2e.sa');
  await page.waitForSelector('.nav');
  await page.evaluate(() => { location.hash = 'settings/templates'; });
  await page.click('[data-act=templateNew]');
  await page.fill('#ff_name', 'ترحيب قصير');
  await page.fill('#ff_body', 'هلا ');
  await page.click('[data-act=insertVar][data-v="{الاسم}"]');
  await page.type('#ff_body', '، معك ');
  await page.click('[data-act=insertVar][data-v="{الموظف}"]');
  assert.equal(await page.inputValue('#ff_body'), 'هلا {الاسم}، معك {الموظف}');
  await page.click('#formSubmit');
  await page.waitForSelector('.tpl:has-text("ترحيب قصير")');
  await page.close();
});

test('profile: employee cannot rename themselves, requests a change, admin is notified', async () => {
  const rep = await newPage({ width: 820, height: 1180 });
  await login(rep, 'sales@e2e.sa');
  await rep.waitForSelector('.me-btn.at-top');
  await rep.click('.me-btn.at-top');
  await rep.waitForSelector('.pf');
  assert.ok(await rep.isVisible('.pf [data-act=logout]'), 'logout visible on tablet');
  await rep.click('.pf [data-act=requestChange]');
  await rep.selectOption('#ff_field', 'jobTitle');
  await rep.fill('#ff_value', 'قائد فريق (Team Leader)');
  await rep.click('#formSubmit');
  await rep.waitForSelector('.toast:has-text("تم إرسال الطلب")');
  await rep.close();

  const admin = await newPage();
  await login(admin, 'admin@e2e.sa');
  await admin.waitForSelector('.badge');
  await admin.click('[data-act=bellToggle]');
  await admin.click('.nt-item:has-text("يطلب تعديل")');
  await admin.waitForSelector('[data-act=decideRequest][data-d=approve]');
  await admin.click('[data-act=decideRequest][data-d=approve]');
  await admin.waitForSelector('td:has-text("قائد فريق")');
  assert.deepEqual(admin.errors, []);
  await admin.close();
});

test('workspaces: rename stages, create a second workspace and switch', async () => {
  const page = await newPage();
  await login(page, 'admin@e2e.sa');
  await page.waitForSelector('.nav');
  await page.evaluate(() => { location.hash = 'settings/workspace'; });
  await page.fill('[data-stage=won]', 'تم التعاقد');
  await page.click('[data-act=saveWorkspace]');
  await page.waitForSelector('.toast:has-text("تم حفظ")');
  await page.evaluate(() => { location.hash = 'deals'; });
  await page.waitForSelector('.col-h b:has-text("تم التعاقد")');
  await page.evaluate(() => { location.hash = 'settings/workspace'; });
  await page.click('[data-act=newWorkspace]');
  await page.fill('#ff_name', 'متجر الملابس');
  await page.click('#formSubmit');
  await page.waitForFunction(() => document.querySelector('#wsName')?.textContent === 'متجر الملابس');
  await page.click('.me-btn.at-rail');
  await page.click('.pf [data-act=switchWorkspace]:not([aria-pressed=true])');
  await page.waitForFunction(() => document.querySelector('#wsName')?.textContent !== 'متجر الملابس');
  assert.deepEqual(page.errors, []);
  await page.close();
});

test('tablet sizes: no sideways scrolling', async () => {
  for (const viewport of [{ width: 820, height: 1180 }, { width: 1180, height: 820 }]) {
    const page = await newPage(viewport);
    await login(page, 'admin@e2e.sa');
    await page.waitForSelector('.kpis, .empty-big');
    for (const r of ['dashboard', 'leads', 'deals', 'reports', 'settings']) {
      await page.evaluate((h) => { location.hash = h; }, r);
      await page.waitForTimeout(150);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1), false, `${r} at ${viewport.width}px`);
    }
    await page.close();
  }
});
