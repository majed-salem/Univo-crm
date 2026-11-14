import { Router } from 'express';
import { asyncRoute, notFound, forbidden } from '../../lib/errors.js';
import { parseBody } from '../../lib/validate.js';
import { requirePerm } from '../../middleware/auth.js';
import { resolveOwner } from '../../services/access.js';
import { LEAD_STATUSES } from '../../../public/js/shared/constants.js';

export const contactSchema = {
  name: { type: 'string', label: 'الاسم', required: true, max: 150 },
  company: { type: 'string', label: 'الشركة', max: 150 },
  phone: { type: 'string', label: 'الجوال', max: 30 },
  email: { type: 'string', label: 'البريد', max: 200 },
  city: { type: 'string', label: 'المدينة', max: 80 },
  source: { type: 'string', label: 'المصدر', max: 80 },
  status: { type: 'enum', label: 'الحالة', values: [...LEAD_STATUSES.map((s) => s.key), 'converted'] },
  notes: { type: 'text', label: 'ملاحظات' },
  ownerId: { type: 'id', label: 'المسؤول', nullable: true },
};
// Only on edit: correcting when a record was really created.
const editOnly = { createdAt: { type: 'datetime', label: 'تاريخ الإضافة', required: true } };

export function contactRoutes({ repos, access, notifier, workspaces }) {
  const r = Router();
  const contacts = repos.contacts;

  const load = (req) => {
    const c = contacts.get(req.params.id);
    if (!c || !access.canSeeContact(req.user, c.id)) throw notFound('العميل غير موجود');
    return c;
  };
  const announce = (c, actor) => notifier.notify({
    userId: c.ownerId, actorId: actor.id, workspaceId: c.workspaceId, type: 'lead_assigned',
    title: `تم إسناد ${c.type === 'customer' ? 'عميل' : 'ليد'} لك: ${c.name}`,
    body: [c.company, c.phone, c.source && `المصدر: ${c.source}`, `بواسطة: ${actor.name}`].filter(Boolean).join('\n'),
    link: `#contact/${c.id}`,
  });

  r.get('/:id', (req, res) => res.json(load(req)));

  r.post('/', requirePerm('edit'), asyncRoute(async (req, res) => {
    const body = parseBody(req.body, contactSchema);
    const ownerId = resolveOwner(workspaces, req.user, body.ownerId);
    const c = contacts.insert({ status: 'new', ...body, type: 'lead', ownerId, createdBy: req.user.id, workspaceId: req.user.workspaceId });
    announce(c, req.user);
    res.status(201).json(c);
  }));

  r.patch('/:id', requirePerm('edit'), asyncRoute(async (req, res) => {
    const cur = load(req);
    const body = parseBody(req.body, { ...contactSchema, ...editOnly }, { partial: true });
    if ('ownerId' in body) body.ownerId = resolveOwner(workspaces, req.user, body.ownerId, cur.ownerId);
    if (body.status === 'converted' && cur.type !== 'customer') Object.assign(body, { type: 'customer', convertedAt: new Date().toISOString() });
    const c = contacts.update(cur.id, body);
    if (c.ownerId !== cur.ownerId) announce(c, req.user);
    res.json(c);
  }));

  r.post('/:id/convert', requirePerm('edit'), (req, res) => {
    const cur = load(req);
    if (cur.type === 'customer') return res.json(cur);
    res.json(contacts.update(cur.id, { type: 'customer', status: 'converted', convertedAt: new Date().toISOString() }));
  });

  r.delete('/:id', requirePerm('delete'), (req, res) => {
    contacts.remove(load(req).id);
    res.json({ ok: true });
  });

  return r;
}

export function assertVisibleContact(access, user, id) {
  if (id && !access.canSeeContact(user, id)) throw forbidden('العميل المحدد غير متاح لك');
}
