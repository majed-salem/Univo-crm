/**
 * Record-level visibility, always inside the current workspace (user.workspaceId).
 * Users without "viewAll" only see what is assigned to them:
 *  - contacts they own, or that have a deal they own
 *  - deals they own, or that belong to a contact they own
 *  - activities they created or own, or that belong to a visible contact/deal
 * Every list and every single-record read/write goes through these helpers.
 */
const VISIBLE_CONTACTS = `(owner_id = :me OR id IN (SELECT contact_id FROM deals WHERE owner_id = :me))`;
const VISIBLE_DEALS = `(owner_id = :me OR contact_id IN (SELECT id FROM contacts WHERE owner_id = :me))`;

export function createAccess(db) {
  const q = (sql) => db.prepare(sql);
  const p = (user, extra = {}) => ({ ws: user.workspaceId, ...(user.perms.viewAll ? {} : { me: user.id }), ...extra });
  return {
    contacts(user) {
      if (user.perms.viewAll) return q('SELECT * FROM contacts WHERE workspace_id = :ws ORDER BY created_at DESC').all(p(user));
      return q(`SELECT * FROM contacts WHERE workspace_id = :ws AND ${VISIBLE_CONTACTS} ORDER BY created_at DESC`).all(p(user));
    },
    deals(user) {
      if (user.perms.viewAll) return q('SELECT * FROM deals WHERE workspace_id = :ws ORDER BY created_at DESC').all(p(user));
      return q(`SELECT * FROM deals WHERE workspace_id = :ws AND ${VISIBLE_DEALS} ORDER BY created_at DESC`).all(p(user));
    },
    activities(user) {
      if (user.perms.viewAll) return q('SELECT * FROM activities WHERE workspace_id = :ws ORDER BY created_at DESC').all(p(user));
      return q(`SELECT * FROM activities WHERE workspace_id = :ws AND (by_id = :me OR owner_id = :me
        OR contact_id IN (SELECT id FROM contacts WHERE ${VISIBLE_CONTACTS})
        OR deal_id IN (SELECT id FROM deals WHERE ${VISIBLE_DEALS}))
        ORDER BY created_at DESC`).all(p(user));
    },
    canSeeContact(user, id) {
      if (!id) return false;
      if (user.perms.viewAll) return !!q('SELECT 1 FROM contacts WHERE id = :id AND workspace_id = :ws').get(p(user, { id }));
      return !!q(`SELECT 1 FROM contacts WHERE id = :id AND workspace_id = :ws AND ${VISIBLE_CONTACTS}`).get(p(user, { id }));
    },
    canSeeDeal(user, id) {
      if (!id) return false;
      if (user.perms.viewAll) return !!q('SELECT 1 FROM deals WHERE id = :id AND workspace_id = :ws').get(p(user, { id }));
      return !!q(`SELECT 1 FROM deals WHERE id = :id AND workspace_id = :ws AND ${VISIBLE_DEALS}`).get(p(user, { id }));
    },
    canSeeActivity(user, a) {
      if (!a || a.workspaceId !== user.workspaceId) return false;
      if (user.perms.viewAll || a.byId === user.id || a.ownerId === user.id) return true;
      return this.canSeeContact(user, a.contactId) || this.canSeeDeal(user, a.dealId);
    },
  };
}

/**
 * Who a new or edited record is assigned to.
 * Users without "assign" can only assign to themselves; others may pick any active member of the workspace.
 */
export function resolveOwner(workspaces, user, requested, current) {
  if (requested === undefined) return current === undefined ? user.id : current;
  if (!user.perms.assign) return requested === user.id || requested === current ? requested : user.id;
  if (requested === null) return null;
  return workspaces.isMember(requested, user.workspaceId) ? requested : user.id;
}
