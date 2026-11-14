import { HttpError } from '../lib/errors.js';

/** Simple in-memory fixed-window limiter, keyed per caller (e.g. ip + email). */
export function createRateLimiter({ max, windowMs, message }) {
  const hits = new Map();
  const limiter = {
    check(key) {
      const now = Date.now();
      const entry = hits.get(key);
      if (!entry || now - entry.start > windowMs) {
        hits.set(key, { start: now, count: 1 });
        return;
      }
      entry.count += 1;
      if (entry.count > max) {
        const wait = Math.ceil((windowMs - (now - entry.start)) / 60000);
        throw new HttpError(429, message.replace('{minutes}', String(wait)));
      }
    },
    reset(key) { hits.delete(key); },
  };
  setInterval(() => {
    const now = Date.now();
    for (const [k, v] of hits) if (now - v.start > windowMs) hits.delete(k);
  }, windowMs).unref();
  return limiter;
}
