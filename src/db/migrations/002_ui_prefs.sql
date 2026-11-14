-- Per-user interface preferences (saved date ranges, etc.)
ALTER TABLE users ADD COLUMN ui_prefs TEXT NOT NULL DEFAULT '{}';
