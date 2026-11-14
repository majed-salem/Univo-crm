import { Router } from 'express';
import { asyncRoute, notFound, forbidden, badRequest } from '../../lib/errors.js';
import { parseBody } from '../../lib/validate.js';
import { requirePerm } from '../../middleware/auth.js';
import { resolveOwner } from '../../services/access.js';
import { ACTIVITY_KINDS } from '../../../public/js/shared/constants.js';

export const activitySchema = {
  kind: { type: 'enum', label: 'النوع', values: ACTIVITY_KINDS.map((k) => k.key), required: true },
  text: { type: 'text', label: 'النص', required: true, max: 3000 },
  contactId: { type: 'id', label: 'العميل', nullable: true },
  dealId: { type: 'id', label: 'الصفقة', nullable: true },
  dueAt: { type: 'datetime', label: 'الموعد' },
  done: { type: 'boolean' },
  ownerId: { type: 'id', label: 'المسؤول', nullable: true },
};
const CONTACT_KINDS = ['call', 'whatsapp', 'meeting', 'email'];

export function activityRoutes({ db, config, repos, access, notifier, workspaces }) {
  const r = Router();
  const acts = repos.activities;
  const when = (iso) => new Date(iso).toLocaleString('ar-SA-u-ca-gregory-nu-latn', { timeZone: config.timezone, dateStyle: 'medium', timeStyle: 'short' });

  const load = (req) => {
    const a = acts.get(req.params.id);
    if (!a || !access.canSeeActivity(req.user, a)) throw notFound('النشاط غير موجود');
    return a;
  };
  const announceTask = (a, actor) => a.kind === 'task' && notifier.notify({
    userId: a.ownerId, actorId: actor.id, workspaceId: a.workspaceId, type: 'task_assigned',
    title: `مهمة جديدة لك: ${a.text}`,
    body: `الموعد: ${when(a.dueAt)}\nبواسطة: ${actor.name}`,
    link: a.contactId ? `#contact/${a.contactId}` : '#tasks',
  });

  r.post('/', requirePerm('edit'), asyncRoute(async (req, res) => {
    const body = parseBody(req.body, activitySchema);
    if (body.dealId) {
      if (!access.canSeeDeal(req.user, body.dealId)) throw forbidden('الصفقة غير متاحة لك');
      body.contactId ??= repos.deals.get(body.dealId).contactId;
    }
    if (body.contactId && !access.canSeeContact(req.user, body.contactId)) throw forbidden('العميل غير متاح لك');
    if (body.kind === 'task' && !body.dueAt) throw badRequest('حدد تاريخ ووقت المهمة');
    if (body.kind !== 'task') Object.assign(body, { dueAt: null, done: false });
    const ownerId = resolveOwner(workspaces, req.user, body.ownerId);
    const a = acts.insert({ ...body, ownerId, byId: req.user.id, workspaceId: req.user.workspaceId });
    // Logging real contact with a brand-new lead moves it to "contacted".
    if (CONTACT_KINDS.includes(a.kind) && a.contactId) {
      db.prepare("UPDATE contacts SET status = 'contacted', updated_at = ? WHERE id = ? AND type = 'lead' AND status = 'new'").run(new Date().toISOString(), a.contactId);
    }
    announceTask(a, req.user);
    res.status(201).json(a);
  }));

  r.patch('/:id', requirePerm('edit'), asyncRoute(async (req, res) => {
    const cur = load(req);
    const body = parseBody(req.body, { text: activitySchema.text, dueAt: activitySchema.dueAt, done: activitySchema.done, ownerId: activitySchema.ownerId }, { partial: true });
    if (cur.kind !== 'task' && ('dueAt' in body || 'done' in body)) throw badRequest('الموعد والإنجاز للمهام فقط');
    if ('dueAt' in body && !body.dueAt) throw badRequest('حدد تاريخ ووقت المهمة');
    if ('ownerId' in body) body.ownerId = resolveOwner(workspaces, req.user, body.ownerId, cur.ownerId);
    if ('done' in body) body.doneAt = body.done ? new Date().toISOString() : null;
    if ('dueAt' in body && body.dueAt !== cur.dueAt) body.remindedAt = null;
    const a = acts.update(cur.id, body);
    if (a.ownerId !== cur.ownerId) announceTask(a, req.user);
    res.json(a);
  }));

  // Anyone may delete what they created; deleting others' entries needs the delete permission.
  r.delete('/:id', (req, res) => {
    const cur = load(req);
    if (cur.byId !== req.user.id && !req.user.perms.delete) throw forbidden();
    acts.remove(cur.id);
    res.json({ ok: true });
  });

  return r;
}
