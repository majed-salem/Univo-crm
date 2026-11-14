import { Router } from 'express';
import { asyncRoute, notFound, badRequest } from '../../lib/errors.js';
import { parseBody } from '../../lib/validate.js';
import { requirePerm } from '../../middleware/auth.js';

const CONFIG_KEYS = ['src', 'group', 'metric', 'status', 'source', 'dateField', 'chart'];

function cleanConfig(cfg = {}) {
  const out = {};
  for (const k of CONFIG_KEYS) if (typeof cfg[k] === 'string' && cfg[k].length <= 60) out[k] = cfg[k];
  if (!out.src || !out.group) throw badRequest('اختر مصدر البيانات والتجميع');
  return out;
}

/** Saved custom reports (shared with the team) and each user's starred reports. */
export function reportRoutes({ repos, db }) {
  const r = Router();
  const defs = repos.reportDefs;
  const schema = { name: { type: 'string', label: 'اسم التقرير', required: true, max: 120 }, config: { type: 'object', label: 'إعدادات التقرير', required: true } };

  r.post('/', requirePerm('customReports'), asyncRoute(async (req, res) => {
    const body = parseBody(req.body, schema);
    res.status(201).json(defs.insert({ name: body.name, config: cleanConfig(body.config), createdBy: req.user.id }));
  }));

  r.patch('/:id', requirePerm('customReports'), asyncRoute(async (req, res) => {
    if (!defs.get(req.params.id)) throw notFound('التقرير غير موجود');
    const body = parseBody(req.body, schema, { partial: true });
    if (body.config) body.config = cleanConfig(body.config);
    res.json(defs.update(req.params.id, body));
  }));

  r.delete('/:id', requirePerm('customReports'), (req, res) => {
    defs.remove(req.params.id);
    db.prepare('DELETE FROM favorites WHERE report_key = ?').run(`cr:${req.params.id}`);
    res.json({ ok: true });
  });

  r.put('/favorites/:key', (req, res) => {
    const key = String(req.params.key).slice(0, 80);
    db.prepare('INSERT OR IGNORE INTO favorites (user_id, report_key, created_at) VALUES (?, ?, ?)').run(req.user.id, key, new Date().toISOString());
    res.json({ ok: true });
  });
  r.delete('/favorites/:key', (req, res) => {
    db.prepare('DELETE FROM favorites WHERE user_id = ? AND report_key = ?').run(req.user.id, String(req.params.key));
    res.json({ ok: true });
  });

  return r;
}
