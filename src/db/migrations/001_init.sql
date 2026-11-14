CREATE TABLE users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'sales',
  permissions TEXT NOT NULL DEFAULT '{}',
  notify_prefs TEXT NOT NULL DEFAULT '{}',
  active INTEGER NOT NULL DEFAULT 1,
  must_change_password INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  last_login_at TEXT
);

CREATE TABLE sessions (
  id TEXT PRIMARY KEY,               -- sha256 of the cookie token
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  user_agent TEXT,
  ip TEXT
);
CREATE INDEX idx_sessions_user ON sessions(user_id);

CREATE TABLE password_resets (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  used_at TEXT
);

CREATE TABLE contacts (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL DEFAULT 'lead',          -- lead | customer
  status TEXT NOT NULL DEFAULT 'new',
  name TEXT NOT NULL,
  company TEXT, phone TEXT, email TEXT, city TEXT, source TEXT, notes TEXT,
  owner_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  converted_at TEXT,
  created_by TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX idx_contacts_owner ON contacts(owner_id);

CREATE TABLE deals (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  contact_id TEXT REFERENCES contacts(id) ON DELETE CASCADE,
  amount REAL NOT NULL DEFAULT 0,
  stage TEXT NOT NULL DEFAULT 'qualification',
  close_date TEXT,
  closed_at TEXT,
  loss_reason TEXT,
  notes TEXT,
  owner_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_by TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX idx_deals_owner ON deals(owner_id);
CREATE INDEX idx_deals_contact ON deals(contact_id);

CREATE TABLE activities (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  text TEXT NOT NULL,
  contact_id TEXT REFERENCES contacts(id) ON DELETE CASCADE,
  deal_id TEXT REFERENCES deals(id) ON DELETE CASCADE,
  owner_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  by_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  due_at TEXT,
  done INTEGER NOT NULL DEFAULT 0,
  done_at TEXT,
  reminded_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_activities_contact ON activities(contact_id);
CREATE INDEX idx_activities_due ON activities(kind, done, due_at);

CREATE TABLE notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT,
  link TEXT,
  read_at TEXT,
  emailed_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_notifications_user ON notifications(user_id, created_at);

CREATE TABLE report_defs (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  config TEXT NOT NULL,
  created_by TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE favorites (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  report_key TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, report_key)
);

CREATE TABLE templates (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

INSERT INTO templates (id, name, body, created_at, updated_at) VALUES
 ('tpl-welcome', 'ترحيب بعميل جديد', 'هلا {الاسم}، معك {الموظف} من فريق المبيعات. شكراً لتواصلك معنا، كيف أقدر أخدمك؟', datetime('now'), datetime('now')),
 ('tpl-quote', 'متابعة عرض السعر', 'مساء الخير {الاسم}، حبيت أتابع معك بخصوص عرض السعر ({الصفقة}) بقيمة {المبلغ}. هل عندك أي استفسار؟', datetime('now'), datetime('now')),
 ('tpl-remind', 'تذكير بموعد', 'أهلاً {الاسم}، نذكّرك بموعدنا القادم. إذا تحتاج تغيير الموعد بلغنا هنا.', datetime('now'), datetime('now'));
