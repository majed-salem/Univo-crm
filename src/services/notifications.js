import { newId } from '../lib/crypto.js';
import { emailLayout, escapeHtml } from '../lib/mailer.js';
import { NOTIFICATION_TYPES, effectivePermissions } from '../../public/js/shared/constants.js';

/**
 * Creates in-app notifications and, when the recipient's preferences allow it, emails them.
 * Email is sent in the background; failures are logged and never break the request.
 */
export function createNotifier({ db, mailer, config }) {
  const insert = db.prepare(`INSERT INTO notifications (id, user_id, type, title, body, link, workspace_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
  const markEmailed = db.prepare('UPDATE notifications SET emailed_at = ? WHERE id = ?');
  const getUser = db.prepare('SELECT id, name, email, notify_prefs, active FROM users WHERE id = ?');

  function wantsEmail(user, type) {
    const prefs = JSON.parse(user.notify_prefs || '{}');
    const explicit = prefs.email?.[type];
    if (typeof explicit === 'boolean') return explicit;
    return !!NOTIFICATION_TYPES.find((t) => t.key === type)?.emailDefault;
  }

  const pending = new Set();

  function notify({ userId, type, title, body = '', link = '', actorId = null, workspaceId = null }) {
    if (!userId || userId === actorId) return null;
    const user = getUser.get(userId);
    if (!user || !user.active) return null;
    const id = newId();
    insert.run(id, userId, type, title, body, link, workspaceId, new Date().toISOString());
    if (wantsEmail(user, type)) {
      const p = mailer.send({
        to: user.email,
        subject: title,
        text: `${title}\n\n${body}\n\n${config.appUrl}/${link}`,
        html: emailLayout({ title: escapeHtml(title), body: escapeHtml(body).replace(/\n/g, '<br>'), actionUrl: `${config.appUrl}/${link}`, actionLabel: 'فتح في المنصة' }),
      }).then(() => markEmailed.run(new Date().toISOString(), id))
        .catch((err) => console.error('[mail] failed:', err.message))
        .finally(() => pending.delete(p));
      pending.add(p);
    }
    return id;
  }

  return {
    notify,
    /** Everyone with a given permission (e.g. managers), except the actor. */
    notifyWhere(perm, payload, filter = () => true) {
      for (const u of db.prepare('SELECT id, role, permissions FROM users WHERE active = 1').all()) {
        if (effectivePermissions(u.role, JSON.parse(u.permissions || '{}'))[perm] && filter(u.id)) notify({ ...payload, userId: u.id });
      }
    },
    /** Resolves once queued emails are sent (used by tests and graceful shutdown). */
    flush: () => Promise.all([...pending]),
  };
}
