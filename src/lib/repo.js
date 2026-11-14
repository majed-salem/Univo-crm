import { newId } from './crypto.js';

const toSnake = (k) => k.replace(/[A-Z]/g, (c) => '_' + c.toLowerCase());
const toCamel = (k) => k.replace(/_([a-z])/g, (_, c) => c.toUpperCase());

/**
 * Thin table gateway: converts camelCase API objects to snake_case columns and back.
 * Column names only ever come from validated schema keys, never from raw user input.
 */
export class Repo {
  constructor(db, table, { booleans = [], json = [], hidden = [] } = {}) {
    Object.assign(this, { db, table, booleans, json, hidden });
  }

  toApi(row) {
    if (!row) return null;
    const out = {};
    for (const [col, val] of Object.entries(row)) {
      const key = toCamel(col);
      if (this.hidden.includes(key)) continue;
      if (this.booleans.includes(key)) out[key] = !!val;
      else if (this.json.includes(key)) out[key] = val ? JSON.parse(val) : {};
      else out[key] = val;
    }
    return out;
  }

  toRow(obj) {
    const row = {};
    for (const [key, val] of Object.entries(obj)) {
      let v = val;
      if (this.booleans.includes(key)) v = val ? 1 : 0;
      else if (this.json.includes(key)) v = JSON.stringify(val ?? {});
      row[toSnake(key)] = v === undefined ? null : v;
    }
    return row;
  }

  get(id) {
    return this.toApi(this.db.prepare(`SELECT * FROM ${this.table} WHERE id = ?`).get(id));
  }

  /** `where` is a trusted SQL fragment written in code; values go through `params`. */
  list(where = '', params = [], order = 'created_at DESC') {
    const sql = `SELECT * FROM ${this.table}${where ? ' WHERE ' + where : ''} ORDER BY ${order}`;
    return this.db.prepare(sql).all(...params).map((r) => this.toApi(r));
  }

  insert(obj) {
    const now = new Date().toISOString();
    const row = this.toRow({ id: newId(), createdAt: now, ...obj });
    if (this.hasColumn('updated_at') && !row.updated_at) row.updated_at = now;
    const cols = Object.keys(row);
    this.db.prepare(`INSERT INTO ${this.table} (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`).run(...cols.map((c) => row[c]));
    return this.get(row.id);
  }

  update(id, obj) {
    const row = this.toRow(obj);
    if (this.hasColumn('updated_at')) row.updated_at = new Date().toISOString();
    const cols = Object.keys(row);
    if (!cols.length) return this.get(id);
    this.db.prepare(`UPDATE ${this.table} SET ${cols.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`).run(...cols.map((c) => row[c]), id);
    return this.get(id);
  }

  remove(id) {
    this.db.prepare(`DELETE FROM ${this.table} WHERE id = ?`).run(id);
  }

  hasColumn(col) {
    this._cols ??= new Set(this.db.prepare(`PRAGMA table_info(${this.table})`).all().map((c) => c.name));
    return this._cols.has(col);
  }
}
