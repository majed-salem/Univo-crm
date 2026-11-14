import { hashPassword, verifyPassword, newToken, sha256, newId } from '../../lib/crypto.js';
import { badRequest } from '../../lib/errors.js';
import { defaultNotifyPrefs } from '../../../public/js/shared/constants.js';

export const MIN_PASSWORD = 8;

export function checkPasswordStrength(pw) {
  if (typeof pw !== 'string' || pw.length < MIN_PASSWORD) throw badRequest(`كلمة المرور لازم تكون ${MIN_PASSWORD} أحرف أو أكثر`);
  if (pw.length > 200) throw badRequest('كلمة المرور طويلة جداً');
  if (!/[A-Za-z؀-ۿ]/.test(pw) || !/\d/.test(pw)) throw badRequest('كلمة المرور لازم تحتوي على حروف وأرقام');
}

export function createAuthService({ db, config }) {
  return {
    findByEmail: (email) => db.prepare('SELECT * FROM users WHERE email = ?').get(String(email || '').trim().toLowerCase()),

    verify(row, password) {
      return !!row && row.active === 1 && verifyPassword(String(password || ''), row.password_hash);
    },

    createSession(userId, req) {
      const token = newToken();
      const now = new Date();
      const expires = new Date(now.getTime() + config.sessionDays * 864e5);
      db.prepare('INSERT INTO sessions (id, user_id, created_at, expires_at, user_agent, ip) VALUES (?, ?, ?, ?, ?, ?)')
        .run(sha256(token), userId, now.toISOString(), expires.toISOString(), String(req.get('user-agent') || '').slice(0, 300), req.ip);
      db.prepare('UPDATE users SET last_login_at = ? WHERE id = ?').run(now.toISOString(), userId);
      return { token, expires };
    },

    destroySession: (token) => db.prepare('DELETE FROM sessions WHERE id = ?').run(sha256(token)),
    destroyAllSessions: (userId, exceptToken) => {
      if (exceptToken) db.prepare('DELETE FROM sessions WHERE user_id = ? AND id != ?').run(userId, sha256(exceptToken));
      else db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
    },

    setPassword(userId, password, { mustChange = false } = {}) {
      db.prepare('UPDATE users SET password_hash = ?, must_change_password = ? WHERE id = ?').run(hashPassword(password), mustChange ? 1 : 0, userId);
    },

    createResetToken(userId) {
      const token = newToken();
      db.prepare('INSERT INTO password_resets (token_hash, user_id, expires_at) VALUES (?, ?, ?)')
        .run(sha256(token), userId, new Date(Date.now() + 60 * 60000).toISOString());
      return token;
    },

    consumeResetToken(token) {
      const row = db.prepare('SELECT * FROM password_resets WHERE token_hash = ? AND used_at IS NULL AND expires_at > ?')
        .get(sha256(String(token || '')), new Date().toISOString());
      if (!row) return null;
      db.prepare('UPDATE password_resets SET used_at = ? WHERE token_hash = ?').run(new Date().toISOString(), row.token_hash);
      return row.user_id;
    },

    createUser({ name, email, password, role = 'sales', permissions = {}, mustChange = false }) {
      const id = newId();
      db.prepare(`INSERT INTO users (id, name, email, password_hash, role, permissions, notify_prefs, must_change_password, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(id, name, email.toLowerCase(), hashPassword(password), role, JSON.stringify(permissions), JSON.stringify(defaultNotifyPrefs()), mustChange ? 1 : 0, new Date().toISOString());
      // New users join the default workspace; managers adjust memberships afterwards.
      db.prepare("INSERT OR IGNORE INTO workspace_members (workspace_id, user_id) SELECT id, ? FROM workspaces WHERE id = 'ws-default'").run(id);
      return id;
    },
  };
}
