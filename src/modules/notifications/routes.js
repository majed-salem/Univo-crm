import { Router } from 'express';
import { asyncRoute } from '../../lib/errors.js';

export function notificationRoutes({ db }) {
  const r = Router();
  const toApi = (n) => ({ id: n.id, type: n.type, title: n.title, body: n.body, link: n.link, workspaceId: n.workspace_id, read: !!n.read_at, emailed: !!n.emailed_at, createdAt: n.created_at });

  r.get('/', (req, res) => {
    const items = db.prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 50').all(req.user.id).map(toApi);
    const unread = db.prepare('SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND read_at IS NULL').get(req.user.id).n;
    res.json({ items, unread });
  });

  /** Body: { ids: [...] } to mark some, or { all: true } for everything. */
  r.post('/read', asyncRoute(async (req, res) => {
    const now = new Date().toISOString();
    if (req.body?.all === true) {
      db.prepare('UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL').run(now, req.user.id);
    } else {
      const ids = Array.isArray(req.body?.ids) ? req.body.ids.filter((x) => typeof x === 'string').slice(0, 100) : [];
      const stmt = db.prepare('UPDATE notifications SET read_at = ? WHERE id = ? AND user_id = ? AND read_at IS NULL');
      for (const id of ids) stmt.run(now, id, req.user.id);
    }
    res.json({ ok: true });
  }));

  return r;
}
