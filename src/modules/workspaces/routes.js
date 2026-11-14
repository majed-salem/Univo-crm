import { Router } from 'express';
import { asyncRoute, badRequest, notFound, forbidden } from '../../lib/errors.js';
import { parseBody } from '../../lib/validate.js';
import { newId } from '../../lib/crypto.js';
import { requirePerm } from '../../middleware/auth.js';
import { DEAL_STAGES, LEAD_STATUSES } from '../../../public/js/shared/constants.js';

const short = (v, max) => String(v ?? '').trim().slice(0, max);

/** Validates the labels a workspace may customise; unknown keys are dropped. */
function cleanSettings(input = {}) {
  const out = {};
  const labels = (obj, keys) => {
    const res = {};
    for (const k of keys) { const v = short(obj?.[k], 40); if (v) res[k] = v; }
    return res;
  };
  if (input.stageLabels) out.stageLabels = labels(input.stageLabels, DEAL_STAGES.map((s) => s.key));
  if (input.statusLabels) out.statusLabels = labels(input.statusLabels, LEAD_STATUSES.map((s) => s.key));
  const list = (arr) => [...new Set((Array.isArray(arr) ? arr : []).map((v) => short(v, 60)).filter(Boolean))].slice(0, 40);
  if (input.sources) out.sources = list(input.sources);
  if (input.lossReasons) out.lossReasons = list(input.lossReasons);
  return out;
}

export function workspaceRoutes({ db }) {
  const r = Router();
  const requireAdmin = (req, res, next) => (req.user.role === 'admin' ? next() : next(forbidden('إنشاء المساحات لمدير النظام فقط')));

  // Create a new workspace (admins only). Starts with a copy of the current workspace's message templates.
  r.post('/', requireAdmin, asyncRoute(async (req, res) => {
    const { name } = parseBody(req.body, { name: { type: 'string', label: 'اسم المساحة', required: true, max: 80 } });
    const id = newId();
    const now = new Date().toISOString();
    db.prepare('INSERT INTO workspaces (id, name, settings, created_at) VALUES (?, ?, ?, ?)').run(id, name, '{}', now);
    const copy = db.prepare('INSERT INTO templates (id, name, body, workspace_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)');
    for (const t of db.prepare('SELECT name, body FROM templates WHERE workspace_id = ?').all(req.user.workspaceId)) copy.run(newId(), t.name, t.body, id, now, now);
    res.status(201).json({ id, name, settings: {} });
  }));

  // Rename the current workspace and customise its labels and lists.
  r.patch('/current', requirePerm('manageWorkspace'), asyncRoute(async (req, res) => {
    const body = parseBody(req.body, {
      name: { type: 'string', label: 'اسم المساحة', required: true, max: 80 },
      settings: { type: 'object', label: 'المسميات' },
    }, { partial: true });
    const ws = db.prepare('SELECT * FROM workspaces WHERE id = ?').get(req.user.workspaceId);
    if (!ws) throw notFound();
    if (body.name !== undefined) db.prepare('UPDATE workspaces SET name = ? WHERE id = ?').run(body.name, ws.id);
    if (body.settings !== undefined) {
      const merged = { ...JSON.parse(ws.settings || '{}'), ...cleanSettings(body.settings) };
      if (body.settings.reset === true) Object.keys(merged).forEach((k) => delete merged[k]);
      db.prepare('UPDATE workspaces SET settings = ? WHERE id = ?').run(JSON.stringify(merged), ws.id);
    }
    const row = db.prepare('SELECT * FROM workspaces WHERE id = ?').get(ws.id);
    if (!row) throw badRequest();
    res.json({ id: row.id, name: row.name, settings: JSON.parse(row.settings) });
  }));

  return r;
}
