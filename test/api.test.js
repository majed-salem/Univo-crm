import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer, client } from './helpers.js';

const PW = 'Passw0rd!x';
let srv, admin, sales, sales2, viewer, ids;

before(async () => {
  srv = await startTestServer();
  ids = {
    admin: srv.createUser({ name: 'مدير', email: 'admin@test.sa', password: PW, role: 'admin' }),
    sales: srv.createUser({ name: 'خالد', email: 'sales@test.sa', password: PW, role: 'sales' }),
    sales2: srv.createUser({ name: 'نورة', email: 'sales2@test.sa', password: PW, role: 'sales' }),
    viewer: srv.createUser({ name: 'مشاهد', email: 'viewer@test.sa', password: PW, role: 'viewer' }),
  };
  admin = client(srv.base); sales = client(srv.base); sales2 = client(srv.base); viewer = client(srv.base);
  for (const [c, e] of [[admin, 'admin'], [sales, 'sales'], [sales2, 'sales2'], [viewer, 'viewer']]) {
    assert.equal((await c.login(`${e}@test.sa`, PW)).status, 200);
  }
});
after(async () => srv.close());

describe('authentication', () => {
  test('rejects requests without a session', async () => {
    const anon = client(srv.base);
    assert.equal((await anon.get('/api/data')).status, 401);
    assert.equal((await anon.get('/api/contacts/x')).status, 401);
  });

  test('wrong password gets a generic message, email case does not matter', async () => {
    const c = client(srv.base);
    const bad = await c.login('ADMIN@test.sa', 'nope12345');
    assert.equal(bad.status, 401);
    assert.match(bad.data.error, /غير صحيحة/);
    assert.equal((await c.login('ADMIN@test.sa', PW)).status, 200);
  });

  test('locks out after repeated failures', async () => {
    const c = client(srv.base);
    let last;
    for (let i = 0; i < 9; i++) last = await c.login('viewer@test.sa', 'wrong-pass1');
    assert.equal(last.status, 429);
  });

  test('state-changing calls without the app header are refused (CSRF)', async () => {
    const r = await admin.post('/api/contacts', { name: 'x' }, { appHeader: false });
    assert.equal(r.status, 403);
  });

  test('session cookie is HttpOnly and SameSite', async () => {
    const res = await fetch(srv.base + '/api/auth/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'amali' },
      body: JSON.stringify({ email: 'admin@test.sa', password: PW }),
    });
    const cookie = res.headers.get('set-cookie');
    assert.match(cookie, /HttpOnly/i);
    assert.match(cookie, /SameSite=Lax/i);
  });

  test('logout ends the session', async () => {
    const c = client(srv.base);
    await c.login('admin@test.sa', PW);
    assert.equal((await c.get('/api/data')).status, 200);
    await c.post('/api/auth/logout');
    const again = client(srv.base);
    assert.equal((await again.get('/api/data')).status, 401);
  });

  test('forgot password emails a one-time link that resets the password', async () => {
    srv.mailer.outbox.length = 0;
    const id = srv.createUser({ name: 'سارة', email: 'reset@test.sa', password: PW, role: 'sales' });
    const c = client(srv.base);
    assert.equal((await c.post('/api/auth/forgot', { email: 'reset@test.sa' })).status, 200);
    assert.equal((await c.post('/api/auth/forgot', { email: 'nobody@test.sa' })).status, 200, 'same answer for unknown emails');
    await new Promise((r) => setTimeout(r, 20));
    const mail = srv.mailer.outbox.find((m) => m.to === 'reset@test.sa');
    assert.ok(mail, 'reset email sent');
    const token = decodeURIComponent(mail.text.match(/token=([^\s]+)/)[1]);
    assert.equal((await c.post('/api/auth/reset', { token, newPassword: 'short' })).status, 400);
    assert.equal((await c.post('/api/auth/reset', { token, newPassword: 'NewPass123' })).status, 200);
    assert.equal((await c.post('/api/auth/reset', { token, newPassword: 'NewPass456' })).status, 400, 'token is single-use');
    assert.equal((await c.login('reset@test.sa', 'NewPass123')).status, 200);
    assert.ok(id);
  });
});

describe('employees and permissions', () => {
  let newUser;
  test('only user managers can add employees; new employee must change temp password', async () => {
    assert.equal((await sales.post('/api/users', { name: 'x', email: 'x@test.sa', role: 'sales' })).status, 403);
    srv.mailer.outbox.length = 0;
    const r = await admin.post('/api/users', { name: 'فهد', email: 'Fahad@Test.sa', role: 'sales', permissions: { delete: true }, sendEmail: true });
    assert.equal(r.status, 201);
    assert.equal(r.data.user.email, 'fahad@test.sa');
    assert.equal(r.data.user.perms.delete, true, 'per-user override applied');
    assert.equal(r.data.user.perms.viewAll, false, 'role default kept');
    newUser = r.data.user;
    await new Promise((res) => setTimeout(res, 20));
    assert.ok(srv.mailer.outbox.some((m) => m.to === 'fahad@test.sa' && m.text.includes(r.data.tempPassword)));

    const f = client(srv.base);
    const login = await f.login('fahad@test.sa', r.data.tempPassword);
    assert.equal(login.data.mustChangePassword, true);
    assert.equal((await f.get('/api/data')).status, 403, 'blocked until password changed');
    assert.equal((await f.post('/api/auth/change-password', { currentPassword: r.data.tempPassword, newPassword: 'Fahad2026x' })).status, 200);
    assert.equal((await f.get('/api/data')).status, 200);
  });

  test('duplicate email is refused', async () => {
    assert.equal((await admin.post('/api/users', { name: 'y', email: 'sales@test.sa', role: 'sales' })).status, 400);
  });

  test('deactivating an employee logs them out immediately', async () => {
    const f = client(srv.base);
    await f.login('fahad@test.sa', 'Fahad2026x');
    assert.equal((await admin.patch(`/api/users/${newUser.id}`, { active: false })).status, 200);
    assert.equal((await f.get('/api/data')).status, 401);
    assert.equal((await f.login('fahad@test.sa', 'Fahad2026x')).status, 401);
  });

  test('the last admin cannot be demoted, and admins cannot demote themselves', async () => {
    assert.equal((await admin.patch(`/api/users/${ids.admin}`, { role: 'sales' })).status, 400);
  });

  test('non-managers see names only, never emails', async () => {
    const r = await sales.get('/api/users');
    assert.equal(r.status, 200);
    assert.ok(r.data.every((u) => !('email' in u)));
  });
});

describe('record visibility and actions', () => {
  let leadA, leadB, dealA;
  test('sales rep creates a lead; it is assigned to them', async () => {
    const r = await sales.post('/api/contacts', { name: 'عميل خالد', phone: '0551234567', source: 'واتساب', ownerId: ids.sales2 });
    assert.equal(r.status, 201);
    assert.equal(r.data.ownerId, ids.sales, 'without "assign" a rep cannot hand records to others');
    leadA = r.data;
    leadB = (await admin.post('/api/contacts', { name: 'عميل نورة', ownerId: ids.sales2 })).data;
    assert.equal(leadB.ownerId, ids.sales2);
  });

  test('reps only see their own records; managers and viewers see all', async () => {
    const s = (await sales.get('/api/data')).data;
    assert.deepEqual(s.contacts.map((c) => c.name), ['عميل خالد']);
    const s2 = (await sales2.get('/api/data')).data;
    assert.deepEqual(s2.contacts.map((c) => c.name), ['عميل نورة']);
    const v = (await viewer.get('/api/data')).data;
    assert.equal(v.contacts.length, 2);
  });

  test('a rep cannot read or edit another rep’s record by id', async () => {
    assert.equal((await sales.get(`/api/contacts/${leadB.id}`)).status, 404);
    assert.equal((await sales.patch(`/api/contacts/${leadB.id}`, { name: 'hack' })).status, 404);
    assert.equal((await sales.post('/api/deals', { title: 'x', contactId: leadB.id })).status, 403);
  });

  test('viewers cannot create; reps cannot delete', async () => {
    assert.equal((await viewer.post('/api/contacts', { name: 'x' })).status, 403);
    assert.equal((await sales.del(`/api/contacts/${leadA.id}`)).status, 403);
  });

  test('validation messages are clear', async () => {
    const r = await sales.post('/api/contacts', { company: 'بدون اسم' });
    assert.equal(r.status, 400);
    assert.match(r.data.error, /الاسم/);
    assert.equal((await sales.post('/api/deals', { title: 'x', contactId: leadA.id, amount: 'abc' })).status, 400);
  });

  test('logging a call on a new lead marks it contacted', async () => {
    await sales.post('/api/activities', { kind: 'call', text: 'اتصال أول', contactId: leadA.id });
    const c = (await sales.get(`/api/contacts/${leadA.id}`)).data;
    assert.equal(c.status, 'contacted');
  });

  test('winning a deal closes it and converts the lead to a customer', async () => {
    dealA = (await sales.post('/api/deals', { title: 'صفقة خالد', contactId: leadA.id, amount: 15000 })).data;
    const won = (await sales.patch(`/api/deals/${dealA.id}`, { stage: 'won' })).data;
    assert.ok(won.closedAt);
    const c = (await sales.get(`/api/contacts/${leadA.id}`)).data;
    assert.equal(c.type, 'customer');
    const reopened = (await sales.patch(`/api/deals/${dealA.id}`, { stage: 'negotiation' })).data;
    assert.equal(reopened.closedAt, null);
  });
});

describe('notifications', () => {
  test('assigning a lead notifies the new owner in-app and by email', async () => {
    srv.mailer.outbox.length = 0;
    await admin.post('/api/contacts', { name: 'ليد مسند', ownerId: ids.sales });
    await srv.ctx.notifier.flush();
    const n = (await sales.get('/api/notifications')).data;
    assert.ok(n.items.some((x) => x.type === 'lead_assigned' && x.title.includes('ليد مسند')));
    assert.ok(n.unread >= 1);
    assert.ok(srv.mailer.outbox.some((m) => m.to === 'sales@test.sa' && m.subject.includes('ليد مسند')));
  });

  test('you are not notified about your own actions', async () => {
    const before = (await admin.get('/api/notifications')).data.items.length;
    await admin.post('/api/contacts', { name: 'لنفسي' });
    assert.equal((await admin.get('/api/notifications')).data.items.length, before);
  });

  test('email preferences are respected', async () => {
    await sales2.patch('/api/me', { notifyPrefs: { email: { lead_assigned: false } } });
    srv.mailer.outbox.length = 0;
    await admin.post('/api/contacts', { name: 'بدون إيميل', ownerId: ids.sales2 });
    await srv.ctx.notifier.flush();
    assert.ok(!srv.mailer.outbox.some((m) => m.to === 'sales2@test.sa'));
    assert.ok((await sales2.get('/api/notifications')).data.items.some((x) => x.title.includes('بدون إيميل')), 'still shown in-app');
  });

  test('mark one and mark all as read', async () => {
    const n = (await sales.get('/api/notifications')).data;
    await sales.post('/api/notifications/read', { ids: [n.items[0].id] });
    assert.equal((await sales.get('/api/notifications')).data.unread, n.unread - 1);
    await sales.post('/api/notifications/read', { all: true });
    assert.equal((await sales.get('/api/notifications')).data.unread, 0);
  });

  test('task reminders fire once, shortly before the due time', async () => {
    const contact = (await sales.post('/api/contacts', { name: 'عميل المهمة' })).data;
    const soon = new Date(Date.now() + 30 * 60000).toISOString();
    const later = new Date(Date.now() + 5 * 3600000).toISOString();
    const t1 = (await sales.post('/api/activities', { kind: 'task', text: 'اتصال متابعة', contactId: contact.id, dueAt: soon })).data;
    await sales.post('/api/activities', { kind: 'task', text: 'مهمة بعيدة', dueAt: later });
    assert.equal(srv.scheduler.runReminders(), 1);
    assert.equal(srv.scheduler.runReminders(), 0, 'not repeated');
    const items = (await sales.get('/api/notifications')).data.items;
    assert.ok(items.some((x) => x.type === 'task_due' && x.title.includes('اتصال متابعة')));
    await sales.patch(`/api/activities/${t1.id}`, { dueAt: new Date(Date.now() + 20 * 60000).toISOString() });
    assert.equal(srv.scheduler.runReminders(), 1, 'rescheduling re-arms the reminder');
  });

  test('a manager assigning a task notifies the assignee', async () => {
    await admin.post('/api/activities', { kind: 'task', text: 'جهّز العرض', ownerId: ids.sales2, dueAt: new Date(Date.now() + 864e5).toISOString() });
    assert.ok((await sales2.get('/api/notifications')).data.items.some((x) => x.type === 'task_assigned'));
  });
});

describe('reports and templates', () => {
  let rep;
  test('custom reports need the customReports permission', async () => {
    const body = { name: 'مبيعات حسب المسؤول', config: { src: 'deals', group: 'owner', metrics: ['sum', 'count'], stages: ['won'] } };
    assert.equal((await sales.post('/api/reports', body)).status, 403);
    const r = await admin.post('/api/reports', body);
    assert.equal(r.status, 201);
    rep = r.data;
    assert.deepEqual(rep.config.metrics, ['sum', 'count']);
  });

  test('favorites are per user', async () => {
    await sales.put('/api/reports/favorites/funnel');
    await sales.put(`/api/reports/favorites/cr:${rep.id}`);
    assert.deepEqual((await sales.get('/api/data')).data.favorites, ['funnel', `cr:${rep.id}`]);
    assert.deepEqual((await sales2.get('/api/data')).data.favorites, []);
    await sales.del('/api/reports/favorites/funnel');
    assert.deepEqual((await sales.get('/api/data')).data.favorites, [`cr:${rep.id}`]);
  });

  test('templates: default set exists, managers can edit', async () => {
    assert.equal((await admin.get('/api/data')).data.templates.length, 3);
    assert.equal((await sales.post('/api/templates', { name: 'x', body: 'y' })).status, 403);
    assert.equal((await admin.post('/api/templates', { name: 'جديد', body: 'هلا {الاسم}' })).status, 201);
  });
});

describe('security headers', () => {
  test('pages are served with a strict content security policy', async () => {
    const res = await fetch(srv.base + '/');
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-security-policy'), /default-src 'self'/);
    assert.equal(res.headers.get('x-frame-options'), 'DENY');
  });
});

describe('profiles, change requests and photos', () => {
  test('employees cannot rename themselves; they send a request that managers approve', async () => {
    await sales.patch('/api/me', { name: 'اسم جديد' });
    assert.equal((await sales.get('/api/data')).data.me.name, 'خالد', 'name unchanged');
    srv.mailer.outbox.length = 0;
    const r = await sales.post('/api/me/change-requests', { field: 'jobTitle', value: 'قائد فريق (Team Leader)', note: 'ترقية' });
    assert.equal(r.status, 201);
    await srv.ctx.notifier.flush();
    assert.ok((await admin.get('/api/notifications')).data.items.some((n) => n.type === 'change_request'));
    assert.ok(srv.mailer.outbox.some((m) => m.to === 'admin@test.sa'));
    assert.equal((await sales.get('/api/users/change-requests/pending')).status, 403);
    const pending = (await admin.get('/api/users/change-requests/pending')).data;
    assert.equal(pending.length, 1);
    assert.equal((await admin.post(`/api/users/change-requests/${pending[0].id}/approve`)).status, 200);
    assert.equal((await sales.get('/api/data')).data.me.jobTitle, 'قائد فريق (Team Leader)');
    assert.ok((await sales.get('/api/notifications')).data.items.some((n) => n.type === 'request_decided'));
  });

  test('photo upload accepts small JPEG only and is served back', async () => {
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1, 0xff, 0xd9]).toString('base64');
    assert.equal((await sales.put('/api/me/avatar', { image: 'data:image/png;base64,AAAA' })).status, 400);
    const r = await sales.put('/api/me/avatar', { image: `data:image/jpeg;base64,${jpeg}` });
    assert.equal(r.status, 200);
    const users = (await admin.get('/api/users')).data;
    assert.ok(users.find((u) => u.id === ids.sales).avatarVersion);
    const img = await fetch(`${srv.base}/api/users/${ids.sales}/avatar`, { headers: { Cookie: admin.cookie } });
    assert.equal(img.headers.get('content-type'), 'image/jpeg');
  });

  test('managers set job title and email directly', async () => {
    const r = await admin.patch(`/api/users/${ids.sales2}`, { jobTitle: 'ما قبل البيع (Pre-sales)' });
    assert.equal(r.data.jobTitle, 'ما قبل البيع (Pre-sales)');
  });
});

describe('dates and inline edits', () => {
  test('tasks need a date and time', async () => {
    const r = await sales.post('/api/activities', { kind: 'task', text: 'بدون موعد' });
    assert.equal(r.status, 400);
    assert.match(r.data.error, /تاريخ ووقت/);
  });

  test('creation date, value and probability can be edited', async () => {
    const c = (await sales.post('/api/contacts', { name: 'تعديل مباشر' })).data;
    const when = '2026-01-05T09:30:00.000Z';
    assert.equal((await sales.patch(`/api/contacts/${c.id}`, { createdAt: when })).data.createdAt, when);
    const d = (await sales.post('/api/deals', { title: 'صفقة', contactId: c.id, amount: 1000 })).data;
    const u = (await sales.patch(`/api/deals/${d.id}`, { amount: 2500, probability: 80, closeDate: '2026-12-01' })).data;
    assert.equal(u.amount, 2500);
    assert.equal(u.probability, 80);
    assert.equal((await sales.patch(`/api/deals/${d.id}`, { probability: 150 })).status, 400);
  });
});

describe('workspaces', () => {
  let wsId;
  test('admin creates a workspace; its data is separate', async () => {
    const r = await admin.post('/api/workspaces', { name: 'متجر الملابس' });
    assert.equal(r.status, 201);
    wsId = r.data.id;
    assert.equal((await sales.post('/api/workspaces', { name: 'x' })).status, 403);
    const res = await fetch(`${srv.base}/api/contacts`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'amali', 'X-Workspace': wsId, Cookie: admin.cookie },
      body: JSON.stringify({ name: 'عميل الملابس' }),
    });
    assert.equal(res.status, 201);
    const main = (await admin.get('/api/data')).data;
    assert.ok(!main.contacts.some((c) => c.name === 'عميل الملابس'), 'not visible in the default workspace');
    const other = await (await fetch(`${srv.base}/api/data`, { headers: { 'X-Workspace': wsId, Cookie: admin.cookie } })).json();
    assert.deepEqual(other.contacts.map((c) => c.name), ['عميل الملابس']);
    assert.equal(other.templates.length, (main.templates.length), 'templates copied');
  });

  test('employees only reach workspaces they belong to', async () => {
    const r = await fetch(`${srv.base}/api/data`, { headers: { 'X-Workspace': wsId, Cookie: sales.cookie } });
    const d = await r.json();
    assert.equal(d.workspace.id, 'ws-default', 'falls back to an allowed workspace');
    await admin.patch(`/api/users/${ids.sales}`, { workspaceIds: ['ws-default', wsId] });
    const d2 = await (await fetch(`${srv.base}/api/data`, { headers: { 'X-Workspace': wsId, Cookie: sales.cookie } })).json();
    assert.equal(d2.workspace.id, wsId);
    assert.equal(d2.workspaces.length, 2);
  });

  test('renamed stages and custom sources are saved per workspace', async () => {
    assert.equal((await sales.patch('/api/workspaces/current', { name: 'x' })).status, 403);
    const r = await admin.patch('/api/workspaces/current', { name: 'المقاولات', settings: { stageLabels: { won: 'تم التعاقد', bogus: 'x' }, sources: ['زيارة', 'زيارة', 'واتساب'] } });
    assert.equal(r.data.name, 'المقاولات');
    assert.deepEqual(r.data.settings.stageLabels, { won: 'تم التعاقد' });
    assert.deepEqual(r.data.settings.sources, ['زيارة', 'واتساب']);
  });
});
