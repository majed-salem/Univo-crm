// Usage: npm run backup [-- <target-file>]  → consistent copy of the live database.
import { config } from '../config.js';
import { openDb } from '../db/index.js';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const target = resolve(process.argv[2] || `./backups/crm-${stamp}.db`);
mkdirSync(dirname(target), { recursive: true });
const db = openDb(config.dbFile);
db.prepare('VACUUM INTO ?').run(target);
console.info(`Backup written to ${target}`);
