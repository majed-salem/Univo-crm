/** An error with an HTTP status and a message safe to show to the user (Arabic). */
export class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}
export const badRequest = (msg, details) => new HttpError(400, msg, details);
export const unauthorized = (msg = 'سجّل دخولك أولاً') => new HttpError(401, msg);
export const forbidden = (msg = 'ما عندك صلاحية لهذا الإجراء') => new HttpError(403, msg);
export const notFound = (msg = 'السجل غير موجود') => new HttpError(404, msg);

/** Wraps an async route handler so thrown errors reach the error middleware. */
export const asyncRoute = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
