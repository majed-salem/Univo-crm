import { forbidden } from '../lib/errors.js';

/**
 * Workspaces separate businesses inside one installation (records, templates, reports and labels).
 * Administrators reach every workspace; other employees only those they are members of.
 * The browser sends the chosen workspace in the X-Workspace header.
 */
export function createWorkspaces(db) {
  const toApi = (w) => ({ id: w.id, name: w.name, settings: JSON.parse(w.settings || '{}'), createdAt: w.created_at });
  const svc = {
    toApi,
    accessible(user) {
      const rows = user.role === 'admin'
        ? db.prepare('SELECT * FROM workspaces ORDER BY created_at').all()
        : db.prepare(`SELECT w.* FROM workspaces w JOIN workspace_members m ON m.workspace_id = w.id
            WHERE m.user_id = ? ORDER BY w.created_at`).all(user.id);
      return rows.map(toApi);
    },
    isMember(userId, wsId) {
      const u = db.prepare('SELECT role, active FROM users WHERE id = ?').get(userId);
      if (!u || !u.active) return false;
      if (u.role === 'admin') return true;
      return !!db.prepare('SELECT 1 FROM workspace_members WHERE workspace_id = ? AND user_id = ?').get(wsId, userId);
    },
    memberIds(wsId) {
      return db.prepare(`SELECT id FROM users WHERE active = 1 AND (role = 'admin' OR id IN (SELECT user_id FROM workspace_members WHERE workspace_id = ?))`).all(wsId).map((r) => r.id);
    },
    membershipsOf(userId) {
      return db.prepare('SELECT workspace_id FROM workspace_members WHERE user_id = ?').all(userId).map((r) => r.workspace_id);
    },
    setMemberships(userId, ids) {
      db.prepare('DELETE FROM workspace_members WHERE user_id = ?').run(userId);
      const ins = db.prepare('INSERT OR IGNORE INTO workspace_members (workspace_id, user_id) SELECT id, ? FROM workspaces WHERE id = ?');
      for (const id of ids) ins.run(userId, id);
    },
  };

  /** Middleware: sets req.ws and req.user.workspaceId for every signed-in API call. */
  svc.middleware = (req, res, next) => {
    if (!req.user) return next();
    const list = svc.accessible(req.user);
    const wanted = req.get('X-Workspace');
    const ws = list.find((w) => w.id === wanted) || list[0];
    if (!ws) return next(forbidden('ما عندك مساحة عمل متاحة. تواصل مع مدير النظام'));
    req.ws = ws;
    req.user.workspaceId = ws.id;
    req.user.workspaces = list;
    next();
  };
  return svc;
}
