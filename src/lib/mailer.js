import nodemailer from 'nodemailer';

/**
 * Creates the mail sender.
 * - SMTP configured: sends real email.
 * - Not configured: logs the message so nothing silently disappears in development.
 * - mode 'memory' (tests): keeps messages in `mailer.outbox`.
 */
export function createMailer({ smtp, mode } = {}) {
  const outbox = [];
  let transport = null;
  if (mode !== 'memory' && smtp?.host) {
    transport = nodemailer.createTransport({
      host: smtp.host, port: smtp.port, secure: smtp.secure,
      auth: smtp.user ? { user: smtp.user, pass: smtp.pass } : undefined,
    });
  }
  return {
    outbox,
    enabled: mode === 'memory' || !!transport,
    async send({ to, subject, text, html }) {
      const msg = { from: smtp?.from, to, subject, text, html };
      if (mode === 'memory') { outbox.push(msg); return; }
      if (!transport) { console.info(`[mail:not-configured] to=${to} subject=${subject}`); return; }
      await transport.sendMail(msg);
    },
  };
}

/** Minimal branded RTL email layout. Content values must already be escaped. */
export function emailLayout({ title, body, actionUrl, actionLabel }) {
  return `<!doctype html><html dir="rtl" lang="ar"><body style="margin:0;background:#F2F5F4;font-family:Tahoma,Arial,sans-serif;color:#13201E">
<div style="max-width:520px;margin:24px auto;background:#fff;border-radius:12px;overflow:hidden;border:1px solid #D9E1DE">
<div style="background:#0F2925;color:#fff;padding:16px 20px;font-size:18px;font-weight:bold">عملائي</div>
<div style="padding:20px"><h2 style="margin:0 0 12px;font-size:17px">${title}</h2><div style="font-size:14px;line-height:1.7">${body}</div>
${actionUrl ? `<p style="margin:20px 0 0"><a href="${actionUrl}" style="background:#0E7A68;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none;display:inline-block">${actionLabel || 'فتح المنصة'}</a></p>` : ''}
</div></div></body></html>`;
}

export const escapeHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
