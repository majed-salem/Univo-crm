import { config } from './config.js';
import { openDb } from './db/index.js';
import { createMailer } from './lib/mailer.js';
import { createContext, createApp } from './app.js';
import { createScheduler } from './services/scheduler.js';
import { checkPasswordStrength } from './modules/auth/service.js';

const db = openDb(config.dbFile);
const mailer = createMailer({ smtp: config.smtp });
const ctx = createContext({ db, config, mailer });

// First run: create the admin from ADMIN_EMAIL / ADMIN_PASSWORD when no users exist yet.
const userCount = db.prepare('SELECT COUNT(*) AS n FROM users').get().n;
if (userCount === 0) {
  const { email, password, name } = config.bootstrapAdmin;
  if (email && password) {
    checkPasswordStrength(password);
    ctx.auth.createUser({ name, email, password, role: 'admin' });
    console.info(`[setup] created admin ${email}`);
  } else {
    console.warn('[setup] no users yet. Set ADMIN_EMAIL and ADMIN_PASSWORD, or run: npm run create-admin');
  }
}
if (!mailer.enabled) console.warn('[mail] SMTP not configured: email notifications are logged, not sent.');

const scheduler = createScheduler({ db, notifier: ctx.notifier, config });
scheduler.start();

const server = createApp(ctx).listen(config.port, () => console.info(`[server] ${config.appUrl} (port ${config.port})`));

function shutdown() {
  scheduler.stop();
  server.close(async () => { await ctx.notifier.flush(); db.close(); process.exit(0); });
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
