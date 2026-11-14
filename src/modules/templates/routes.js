import { Router } from 'express';
import { asyncRoute, notFound } from '../../lib/errors.js';
import { parseBody } from '../../lib/validate.js';
import { requirePerm } from '../../middleware/auth.js';

export function templateRoutes({ repos }) {
  const r = Router();
  const t = repos.templates;
  const schema = { name: { type: 'string', label: 'اسم القالب', required: true, max: 100 }, body: { type: 'text', label: 'نص الرسالة', required: true, max: 2000 } };

  r.post('/', requirePerm('manageTemplates'), asyncRoute(async (req, res) => res.status(201).json(t.insert(parseBody(req.body, schema)))));
  r.patch('/:id', requirePerm('manageTemplates'), asyncRoute(async (req, res) => {
    if (!t.get(req.params.id)) throw notFound('القالب غير موجود');
    res.json(t.update(req.params.id, parseBody(req.body, schema, { partial: true })));
  }));
  r.delete('/:id', requirePerm('manageTemplates'), (req, res) => { t.remove(req.params.id); res.json({ ok: true }); });
  return r;
}
