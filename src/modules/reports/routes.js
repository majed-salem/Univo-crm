import { Router } from 'express';
import { asyncRoute, notFound, badRequest } from '../../lib/errors.js';
import { parseBody } from '../../lib/validate.js';
import { requirePerm } from '../../middleware/auth.js';

const STRING_KEYS = ['src', 'group', 'dateField', 'chart'];
const LIST_KEYS = ['metrics', 'stages', 'statuses', 'sources', 'owners'];

/** Keeps only known options: single choices are short strings, multi-choices are short string lists. */
function cleanConfig(cfg = {}) {
  const out = {};
  for (const k of STRING_KEYS) if (typeof cfg[k] === 'string' && cfg[k].length <= 60) out[k] = cfg[k];
  for (const k of LIST_KEYS) {
    if (Array.isArray(cfg[k])) out[k] = cfg[k].filter((v) => typeof v === 'string' && v.length <= 80).slice(0, 40);
  }
  if (!out.src || !out.group) throw badRequest('اختر مصدر البيانات والتجميع');
  return out;
}

/** Saved custom reports (shared with the team) and each user's starred reports. */
export function reportRoutes({ repos, db }) {
  const r = Router();
  const defs = repos.reportDefs;
  const inWs = (req) => {
    const d = defs.get(req.params.id);
    if (!d || d.workspaceId !== req.user.workspaceId) throw notFound('التقرير غير موجود');
    return d;
  };
  const schema = { name: { type: 'string', label: 'اسم التقرير', required: true, max: 120 }, config: { type: 'object', label: 'إعدادات التقرير', required: true } };

  r.post('/', requirePerm('customReports'), asyncRoute(async (req, res) => {
    const body = parseBody(req.body, schema);
    res.status(201).json(defs.insert({ name: body.name, config: cleanConfig(body.config), createdBy: req.user.id, workspaceId: req.user.workspaceId }));
  }));

  r.patch('/:id', requirePerm('customReports'), asyncRoute(async (req, res) => {
    inWs(req);
    const body = parseBody(req.body, schema, { partial: true });
    if (body.config) body.config = cleanConfig(body.config);
    res.json(defs.update(req.params.id, body));
  }));

  r.delete('/:id', requirePerm('customReports'), (req, res) => {
    defs.remove(inWs(req).id);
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
