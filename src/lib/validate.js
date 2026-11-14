import { badRequest } from './errors.js';

/**
 * Picks and coerces the fields named in `schema` from `body`.
 * Field spec: { type: 'string'|'text'|'number'|'boolean'|'enum'|'date'|'datetime'|'id'|'email'|'list'|'object',
 *               label, required, max, min, values, nullable }
 * With `partial`, missing fields are skipped (PATCH); otherwise required fields must be present.
 */
export function parseBody(body, schema, { partial = false } = {}) {
  const src = body && typeof body === 'object' ? body : {};
  const out = {};
  for (const [key, spec] of Object.entries(schema)) {
    const has = Object.prototype.hasOwnProperty.call(src, key);
    if (!has) {
      if (!partial && spec.required) throw badRequest(`الحقل "${spec.label || key}" مطلوب`);
      continue;
    }
    out[key] = coerce(src[key], spec, key);
    if (spec.required && (out[key] === null || out[key] === '')) throw badRequest(`الحقل "${spec.label || key}" مطلوب`);
  }
  return out;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function coerce(value, spec, key) {
  const name = spec.label || key;
  if (value === null || value === undefined || value === '') {
    if (spec.type === 'boolean') return false;
    if (spec.type === 'number') return spec.nullable ? null : 0;
    return spec.type === 'string' || spec.type === 'text' ? (spec.nullable ? null : '') : null;
  }
  switch (spec.type) {
    case 'string':
    case 'text': {
      const s = String(value).trim();
      const max = spec.max || (spec.type === 'text' ? 5000 : 200);
      if (s.length > max) throw badRequest(`"${name}" أطول من المسموح (${max} حرف)`);
      return s;
    }
    case 'email': {
      const s = String(value).trim().toLowerCase();
      if (!EMAIL_RE.test(s) || s.length > 200) throw badRequest(`"${name}" غير صحيح`);
      return s;
    }
    case 'number': {
      const n = Number(value);
      if (!Number.isFinite(n)) throw badRequest(`"${name}" لازم يكون رقم`);
      if (spec.min !== undefined && n < spec.min) throw badRequest(`"${name}" أقل من المسموح`);
      if (spec.max !== undefined && n > spec.max) throw badRequest(`"${name}" أكبر من المسموح`);
      return n;
    }
    case 'boolean':
      return value === true || value === 1 || value === '1' || value === 'true';
    case 'enum':
      if (!spec.values.includes(value)) throw badRequest(`قيمة "${name}" غير مقبولة`);
      return value;
    case 'date':
      if (!DATE_RE.test(String(value))) throw badRequest(`تاريخ "${name}" غير صحيح`);
      return String(value);
    case 'datetime': {
      const d = new Date(value);
      if (Number.isNaN(d.getTime())) throw badRequest(`وقت "${name}" غير صحيح`);
      return d.toISOString();
    }
    case 'id':
      if (typeof value !== 'string' || value.length > 100) throw badRequest(`"${name}" غير صحيح`);
      return value;
    case 'list':
      if (!Array.isArray(value) || value.length > 100 || value.some((v) => typeof v !== 'string' || v.length > 100)) throw badRequest(`"${name}" غير صحيح`);
      return value;
    case 'object':
      if (typeof value !== 'object' || Array.isArray(value)) throw badRequest(`"${name}" غير صحيح`);
      return value;
    default:
      throw new Error(`Unknown field type ${spec.type}`);
  }
}
