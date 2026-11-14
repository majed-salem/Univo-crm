import { Router } from 'express';
import { asyncRoute, notFound } from '../../lib/errors.js';
import { parseBody } from '../../lib/validate.js';
import { requirePerm } from '../../middleware/auth.js';
import { resolveOwner } from '../../services/access.js';
import { assertVisibleContact } from '../contacts/routes.js';
import { DEAL_STAGES, CLOSED_STAGES, stageName } from '../../../public/js/shared/constants.js';

export const dealSchema = {
  title: { type: 'string', label: 'اسم الصفقة', required: true, max: 200 },
  contactId: { type: 'id', label: 'العميل', required: true },
  amount: { type: 'number', label: 'القيمة', min: 0 },
  probability: { type: 'number', label: 'الاحتمالية', min: 0, max: 100, nullable: true },
  stage: { type: 'enum', label: 'المرحلة', values: DEAL_STAGES.map((s) => s.key) },
  closeDate: { type: 'date', label: 'تاريخ الإغلاق المتوقع' },
  lossReason: { type: 'string', label: 'سبب الخسارة', max: 100 },
  notes: { type: 'text', label: 'ملاحظات' },
  ownerId: { type: 'id', label: 'المسؤول', nullable: true },
};
const editOnly = {
  createdAt: { type: 'datetime', label: 'تاريخ الإنشاء', required: true },
  closedAt: { type: 'datetime', label: 'تاريخ الإغلاق' },
};

const money = (n) => `${Math.round(+n || 0).toLocaleString('en-US')} ر.س`;

export function dealRoutes({ repos, access, notifier, workspaces }) {
  const r = Router();
  const deals = repos.deals;

  const load = (req) => {
    const d = deals.get(req.params.id);
    if (!d || !access.canSeeDeal(req.user, d.id)) throw notFound('الصفقة غير موجودة');
    return d;
  };

  /** Side effects of entering a stage: closing date, lead→customer conversion, notifications. */
  function onStage(deal, prevStage, req) {
    if (deal.stage === prevStage) return deal;
    const actor = req.user;
    const closing = CLOSED_STAGES.includes(deal.stage);
    deal = deals.update(deal.id, { closedAt: closing ? new Date().toISOString() : null });
    if (deal.stage === 'won') {
      const c = repos.contacts.get(deal.contactId);
      if (c && c.type !== 'customer') repos.contacts.update(c.id, { type: 'customer', status: 'converted', convertedAt: new Date().toISOString() });
    }
    if (closing) {
      const payload = {
        actorId: actor.id, workspaceId: deal.workspaceId, type: 'deal_closed',
        title: `صفقة ${stageName(req.ws.settings, deal.stage)}: ${deal.title}`,
        body: `القيمة: ${money(deal.amount)}\nبواسطة: ${actor.name}${deal.lossReason ? `\nسبب الخسارة: ${deal.lossReason}` : ''}`,
        link: `#deal/${deal.id}`,
      };
      notifier.notifyWhere('viewAll', payload, (uid) => workspaces.isMember(uid, deal.workspaceId));
      if (deal.ownerId) notifier.notify({ ...payload, userId: deal.ownerId });
    }
    return deal;
  }

  const announce = (d, req) => notifier.notify({
    userId: d.ownerId, actorId: req.user.id, workspaceId: d.workspaceId, type: 'deal_assigned',
    title: `تم إسناد صفقة لك: ${d.title}`,
    body: `القيمة: ${money(d.amount)}\nالمرحلة: ${stageName(req.ws.settings, d.stage)}\nبواسطة: ${req.user.name}`,
    link: `#deal/${d.id}`,
  });

  r.post('/', requirePerm('edit'), asyncRoute(async (req, res) => {
    const body = parseBody(req.body, dealSchema);
    assertVisibleContact(access, req.user, body.contactId);
    const ownerId = resolveOwner(workspaces, req.user, body.ownerId);
    let d = deals.insert({ stage: 'qualification', ...body, ownerId, createdBy: req.user.id, workspaceId: req.user.workspaceId });
    announce(d, req);
    d = onStage(d, 'qualification', req);
    res.status(201).json(d);
  }));

  r.patch('/:id', requirePerm('edit'), asyncRoute(async (req, res) => {
    const cur = load(req);
    const body = parseBody(req.body, { ...dealSchema, ...editOnly }, { partial: true });
    if (body.contactId) assertVisibleContact(access, req.user, body.contactId);
    if ('ownerId' in body) body.ownerId = resolveOwner(workspaces, req.user, body.ownerId, cur.ownerId);
    let d = deals.update(cur.id, body);
    if (d.ownerId !== cur.ownerId) announce(d, req);
    d = onStage(d, cur.stage, req);
    res.json(d);
  }));

  r.delete('/:id', requirePerm('delete'), (req, res) => {
    deals.remove(load(req).id);
    res.json({ ok: true });
  });

  return r;
}
