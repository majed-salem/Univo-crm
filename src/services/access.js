/**
 * Record-level visibility. Users without "viewAll" only see what is assigned to them:
 *  - contacts they own, or that have a deal they own
 *  - deals they own, or that belong to a contact they own
 *  - activities they created or own, or that belong to a visible contact/deal
 * Every list and every single-record read/write goes through these helpers.
 */
const VISIBLE_CONTACTS = `(owner_id = :me OR id IN (SELECT contact_id FROM deals WHERE owner_id = :me))`;
const VISIBLE_DEALS = `(owner_id = :me OR contact_id IN (SELECT id FROM contacts WHERE owner_id = :me))`;

export function createAccess(db) {
  const q = (sql) => db.prepare(sql);
  return {
    contacts(user) {
      if (user.perms.viewAll) return q('SELECT * FROM contacts ORDER BY created_at DESC').all();
      return q(`SELECT * FROM contacts WHERE ${VISIBLE_CONTACTS} ORDER BY created_at DESC`).all({ me: user.id });
    },
    deals(user) {
      if (user.perms.viewAll) return q('SELECT * FROM deals ORDER BY created_at DESC').all();
      return q(`SELECT * FROM deals WHERE ${VISIBLE_DEALS} ORDER BY created_at DESC`).all({ me: user.id });
    },
    activities(user) {
      if (user.perms.viewAll) return q('SELECT * FROM activities ORDER BY created_at DESC').all();
      return q(`SELECT * FROM activities WHERE by_id = :me OR owner_id = :me
        OR contact_id IN (SELECT id FROM contacts WHERE ${VISIBLE_CONTACTS})
        OR deal_id IN (SELECT id FROM deals WHERE ${VISIBLE_DEALS})
        ORDER BY created_at DESC`).all({ me: user.id });
    },
    canSeeContact(user, id) {
      if (!id) return false;
      if (user.perms.viewAll) return !!q('SELECT 1 FROM contacts WHERE id = ?').get(id);
      return !!q(`SELECT 1 FROM contacts WHERE id = :id AND ${VISIBLE_CONTACTS}`).get({ id, me: user.id });
    },
    canSeeDeal(user, id) {
      if (!id) return false;
      if (user.perms.viewAll) return !!q('SELECT 1 FROM deals WHERE id = ?').get(id);
      return !!q(`SELECT 1 FROM deals WHERE id = :id AND ${VISIBLE_DEALS}`).get({ id, me: user.id });
    },
    canSeeActivity(user, a) {
      if (!a) return false;
      if (user.perms.viewAll || a.byId === user.id || a.ownerId === user.id) return true;
      return this.canSeeContact(user, a.contactId) || this.canSeeDeal(user, a.dealId);
    },
  };
}

/**
 * Who a new or edited record is assigned to.
 * Users without "assign" can only assign to themselves; others may pick any active user.
 */
export function resolveOwner(db, user, requested, current) {
  if (requested === undefined) return current === undefined ? user.id : current;
  if (!user.perms.assign) return requested === user.id || requested === current ? requested : user.id;
  if (requested === null) return null;
  const ok = db.prepare('SELECT 1 FROM users WHERE id = ? AND active = 1').get(requested);
  return ok ? requested : user.id;
}
