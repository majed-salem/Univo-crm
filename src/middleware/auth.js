import { sha256 } from '../lib/crypto.js';
import { unauthorized, forbidden, HttpError } from '../lib/errors.js';
import { effectivePermissions } from '../../public/js/shared/constants.js';

export const SESSION_COOKIE = 'amali_sid';

export function parseCookies(header = '') {
  const out = {};
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

/** Turns a users row into the request user (never includes the password hash). */
export function toRequestUser(row) {
  const overrides = JSON.parse(row.permissions || '{}');
  return {
    id: row.id, name: row.name, email: row.email, role: row.role,
    permissionOverrides: overrides,
    perms: effectivePermissions(row.role, overrides),
    notifyPrefs: JSON.parse(row.notify_prefs || '{}'),
    uiPrefs: JSON.parse(row.ui_prefs || '{}'),
    mustChangePassword: !!row.must_change_password,
  };
}

/** Attaches req.user when the session cookie is valid. */
export function loadUser(db) {
  const stmt = db.prepare(`SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.id = ? AND s.expires_at > ? AND u.active = 1`);
  return (req, res, next) => {
    const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
    if (token) {
      const row = stmt.get(sha256(token), new Date().toISOString());
      if (row) req.user = toRequestUser(row);
    }
    next();
  };
}

const PASSWORD_CHANGE_ALLOWED = ['/api/auth/me', '/api/auth/logout', '/api/auth/change-password'];

export function requireAuth(req, res, next) {
  if (!req.user) return next(unauthorized());
  if (req.user.mustChangePassword && !PASSWORD_CHANGE_ALLOWED.includes(req.originalUrl.split('?')[0])) {
    return next(new HttpError(403, 'غيّر كلمة المرور المؤقتة أولاً', { code: 'must_change_password' }));
  }
  next();
}

export const requirePerm = (perm) => (req, res, next) => (req.user?.perms[perm] ? next() : next(forbidden()));
