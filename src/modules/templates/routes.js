import { Router } from 'express';
import { asyncRoute, notFound } from '../../lib/errors.js';
import { parseBody } from '../../lib/validate.js';
import { requirePerm } from '../../middleware/auth.js';

export function templateRoutes({ repos }) {
  const r = Router();
  const t = repos.templates;
  const schema = { name: { type: 'string', label: 'اسم القالب', required: true, max: 100 }, body: { type: 'text', label: 'نص الرسالة', required: true, max: 2000 } };
  const inWs = (req) => {
    const x = t.get(req.params.id);
    if (!x || x.workspaceId !== req.user.workspaceId) throw notFound('القالب غير موجود');
    return x;
  };

  r.post('/', requirePerm('manageTemplates'), asyncRoute(async (req, res) => res.status(201).json(t.insert({ ...parseBody(req.body, schema), workspaceId: req.user.workspaceId }))));
  r.patch('/:id', requirePerm('manageTemplates'), asyncRoute(async (req, res) => res.json(t.update(inWs(req).id, parseBody(req.body, schema, { partial: true })))));
  r.delete('/:id', requirePerm('manageTemplates'), (req, res) => { t.remove(inWs(req).id); res.json({ ok: true }); });
  return r;
}
