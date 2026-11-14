import express from 'express';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { HttpError } from './lib/errors.js';
import { Repo } from './lib/repo.js';
import { securityHeaders, requireAppHeader } from './middleware/security.js';
import { loadUser, requireAuth } from './middleware/auth.js';
import { createAccess } from './services/access.js';
import { createWorkspaces } from './services/workspaces.js';
import { createNotifier } from './services/notifications.js';
import { createAuthService } from './modules/auth/service.js';
import { authRoutes } from './modules/auth/routes.js';
import { userRoutes, meRoutes } from './modules/users/routes.js';
import { contactRoutes } from './modules/contacts/routes.js';
import { dealRoutes } from './modules/deals/routes.js';
import { activityRoutes } from './modules/activities/routes.js';
import { notificationRoutes } from './modules/notifications/routes.js';
import { reportRoutes } from './modules/reports/routes.js';
import { templateRoutes } from './modules/templates/routes.js';
import { dataRoutes } from './modules/data/routes.js';
import { workspaceRoutes } from './modules/workspaces/routes.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

/** Builds the shared context (db, services) used by every module. */
export function createContext({ db, config, mailer }) {
  const repos = {
    contacts: new Repo(db, 'contacts'),
    deals: new Repo(db, 'deals'),
    activities: new Repo(db, 'activities', { booleans: ['done'] }),
    reportDefs: new Repo(db, 'report_defs', { json: ['config'] }),
    templates: new Repo(db, 'templates'),
  };
  const ctx = { db, config, mailer, repos, access: createAccess(db), workspaces: createWorkspaces(db), auth: createAuthService({ db, config }) };
  ctx.notifier = createNotifier(ctx);
  return ctx;
}

export function createApp(ctx) {
  const app = express();
  app.disable('x-powered-by');
  if (ctx.config.trustProxy) app.set('trust proxy', 1);
  app.use(securityHeaders(ctx.config));
  app.use(express.json({ limit: '200kb' }));
  app.use('/api', requireAppHeader, loadUser(ctx.db));

  app.use('/api/auth', authRoutes(ctx));
  app.use('/api', requireAuth, ctx.workspaces.middleware);
  app.use('/api/me', meRoutes(ctx));
  app.use('/api/data', dataRoutes(ctx));
  app.use('/api/users', userRoutes(ctx));
  app.use('/api/contacts', contactRoutes(ctx));
  app.use('/api/deals', dealRoutes(ctx));
  app.use('/api/activities', activityRoutes(ctx));
  app.use('/api/notifications', notificationRoutes(ctx));
  app.use('/api/reports', reportRoutes(ctx));
  app.use('/api/templates', templateRoutes(ctx));
  app.use('/api/workspaces', workspaceRoutes(ctx));
  app.use('/api', (req, res) => res.status(404).json({ error: 'غير موجود' }));

  app.use('/vendor/chart.umd.min.js', (req, res) => res.sendFile(join(ROOT, 'node_modules/chart.js/dist/chart.umd.js')));
  app.use(express.static(join(ROOT, 'public'), { index: false, maxAge: ctx.config.isProduction ? '1h' : 0 }));
  // Single-page app: every other GET returns the shell.
  app.get('*', (req, res) => res.sendFile(join(ROOT, 'public/index.html')));

  app.use((err, req, res, next) => {
    if (err instanceof HttpError) return res.status(err.status).json({ error: err.message, ...(err.details || {}) });
    if (err.status === 404 || err.statusCode === 404) return res.status(404).json({ error: 'غير موجود' });
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'بيانات غير صحيحة' });
    if (String(err.message).includes('UNIQUE constraint')) return res.status(409).json({ error: 'السجل موجود مسبقاً' });
    if (String(err.message).includes('FOREIGN KEY')) return res.status(400).json({ error: 'سجل مرتبط غير موجود' });
    console.error(err);
    res.status(500).json({ error: 'صار خطأ غير متوقع. حاول مرة ثانية' });
  });
  return app;
}
