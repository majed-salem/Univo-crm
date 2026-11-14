import { resolve } from 'node:path';

const env = process.env;
const appUrl = (env.APP_URL || `http://localhost:${env.PORT || 3000}`).replace(/\/$/, '');

/** All runtime settings come from environment variables (see .env.example). */
export const config = {
  port: Number(env.PORT) || 3000,
  appUrl,
  dbFile: resolve(env.DB_FILE || './data/crm.db'),
  isProduction: env.NODE_ENV === 'production',
  secureCookies: appUrl.startsWith('https://'),
  sessionDays: Number(env.SESSION_DAYS) || 14,
  reminderMinutes: Number(env.REMINDER_MINUTES) || 60,
  timezone: env.APP_TIMEZONE || 'Asia/Riyadh',
  trustProxy: env.TRUST_PROXY === '1',
  smtp: {
    host: env.SMTP_HOST || '',
    port: Number(env.SMTP_PORT) || 587,
    secure: env.SMTP_SECURE === '1',
    user: env.SMTP_USER || '',
    pass: env.SMTP_PASS || '',
    from: env.MAIL_FROM || 'منصة عملائي <no-reply@localhost>',
  },
  bootstrapAdmin: {
    email: env.ADMIN_EMAIL || '',
    password: env.ADMIN_PASSWORD || '',
    name: env.ADMIN_NAME || 'مدير النظام',
  },
};
