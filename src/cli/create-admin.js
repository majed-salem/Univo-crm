// Usage: npm run create-admin -- <email> <password> [name]
import { config } from '../config.js';
import { openDb } from '../db/index.js';
import { createAuthService, checkPasswordStrength } from '../modules/auth/service.js';

const [email, password, ...nameParts] = process.argv.slice(2);
if (!email || !password) {
  console.error('Usage: npm run create-admin -- <email> <password> [name]');
  process.exit(1);
}
const db = openDb(config.dbFile);
const auth = createAuthService({ db, config });
try {
  checkPasswordStrength(password);
  const existing = auth.findByEmail(email);
  if (existing) {
    db.prepare("UPDATE users SET role = 'admin', active = 1 WHERE id = ?").run(existing.id);
    auth.setPassword(existing.id, password);
    console.info(`Updated ${email}: admin with the new password.`);
  } else {
    auth.createUser({ name: nameParts.join(' ') || 'مدير النظام', email, password, role: 'admin' });
    console.info(`Created admin ${email}.`);
  }
} catch (e) {
  console.error(e.message);
  process.exit(1);
}
