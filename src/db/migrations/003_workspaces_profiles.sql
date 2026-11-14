-- Workspaces: separate businesses (e.g. clothing store, contracting) inside one installation.
CREATE TABLE workspaces (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  settings TEXT NOT NULL DEFAULT '{}',   -- renamed stages/statuses, sources, loss reasons
  created_at TEXT NOT NULL
);
INSERT INTO workspaces (id, name, settings, created_at) VALUES ('ws-default', 'مساحة العمل الرئيسية', '{}', datetime('now'));

CREATE TABLE workspace_members (
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (workspace_id, user_id)
);
INSERT INTO workspace_members (workspace_id, user_id) SELECT 'ws-default', id FROM users;

ALTER TABLE contacts ADD COLUMN workspace_id TEXT NOT NULL DEFAULT 'ws-default';
ALTER TABLE deals ADD COLUMN workspace_id TEXT NOT NULL DEFAULT 'ws-default';
ALTER TABLE activities ADD COLUMN workspace_id TEXT NOT NULL DEFAULT 'ws-default';
ALTER TABLE report_defs ADD COLUMN workspace_id TEXT NOT NULL DEFAULT 'ws-default';
ALTER TABLE templates ADD COLUMN workspace_id TEXT NOT NULL DEFAULT 'ws-default';
ALTER TABLE notifications ADD COLUMN workspace_id TEXT;
CREATE INDEX idx_contacts_ws ON contacts(workspace_id);
CREATE INDEX idx_deals_ws ON deals(workspace_id);
CREATE INDEX idx_activities_ws ON activities(workspace_id);

-- Per-deal probability override (NULL = use the stage default).
ALTER TABLE deals ADD COLUMN probability REAL;

-- Employee profile: job title set by managers, photo set by the employee.
ALTER TABLE users ADD COLUMN job_title TEXT;
ALTER TABLE users ADD COLUMN avatar TEXT;
ALTER TABLE users ADD COLUMN avatar_updated_at TEXT;

-- Employees ask managers to change their name, email or job title.
CREATE TABLE change_requests (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  field TEXT NOT NULL,          -- name | email | jobTitle | other
  value TEXT,
  note TEXT,
  status TEXT NOT NULL DEFAULT 'pending',   -- pending | approved | rejected
  decided_by TEXT,
  decided_at TEXT,
  created_at TEXT NOT NULL
);
