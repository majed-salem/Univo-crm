import { Router } from 'express';
import { userToApi } from '../users/routes.js';

/**
 * One call that returns everything the signed-in user may see in the current workspace.
 * The browser computes dashboards, search and reports from this snapshot.
 */
export function dataRoutes({ db, repos, access, workspaces }) {
  const r = Router();
  r.get('/', (req, res) => {
    const u = req.user;
    const me = db.prepare('SELECT * FROM users WHERE id = ?').get(u.id);
    res.json({
      me: { ...u, jobTitle: me.job_title || '', avatarVersion: me.avatar_updated_at || null },
      workspace: req.ws,
      workspaces: u.workspaces.map((w) => ({ id: w.id, name: w.name })),
      members: workspaces.memberIds(req.ws.id),
      contacts: access.contacts(u).map((x) => repos.contacts.toApi(x)),
      deals: access.deals(u).map((x) => repos.deals.toApi(x)),
      activities: access.activities(u).map((x) => repos.activities.toApi(x)),
      users: db.prepare('SELECT * FROM users ORDER BY name').all().map((x) => userToApi(x)),
      templates: repos.templates.list('workspace_id = ?', [req.ws.id], 'name'),
      reportDefs: repos.reportDefs.list('workspace_id = ?', [req.ws.id], 'name'),
      favorites: db.prepare('SELECT report_key FROM favorites WHERE user_id = ? ORDER BY created_at').all(u.id).map((x) => x.report_key),
      unread: db.prepare('SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND read_at IS NULL').get(u.id).n,
    });
  });
  return r;
}
