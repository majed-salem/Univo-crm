import { Router } from 'express';

/**
 * One call that returns everything the signed-in user is allowed to see.
 * The browser computes dashboards and reports from this snapshot.
 */
export function dataRoutes({ db, repos, access }) {
  const r = Router();
  r.get('/', (req, res) => {
    const u = req.user;
    res.json({
      me: u,
      contacts: access.contacts(u).map((x) => repos.contacts.toApi(x)),
      deals: access.deals(u).map((x) => repos.deals.toApi(x)),
      activities: access.activities(u).map((x) => repos.activities.toApi(x)),
      users: db.prepare('SELECT id, name, role, active FROM users ORDER BY name').all().map((x) => ({ ...x, active: !!x.active })),
      templates: repos.templates.list('', [], 'name'),
      reportDefs: repos.reportDefs.list('', [], 'name'),
      favorites: db.prepare('SELECT report_key FROM favorites WHERE user_id = ? ORDER BY created_at').all(u.id).map((x) => x.report_key),
      unread: db.prepare('SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND read_at IS NULL').get(u.id).n,
    });
  });
  return r;
}
