/**
 * Background jobs. Runs every minute:
 *  - task reminders: tasks due within REMINDER_MINUTES get one notification (to the owner, or the creator).
 *  - housekeeping: removes expired sessions and used/expired reset tokens.
 */
export function createScheduler({ db, notifier, config }) {
  const dueTasks = db.prepare(`SELECT a.*, c.name AS contact_name FROM activities a
    LEFT JOIN contacts c ON c.id = a.contact_id
    WHERE a.kind = 'task' AND a.done = 0 AND a.reminded_at IS NULL AND a.due_at IS NOT NULL AND a.due_at <= ?`);
  const markReminded = db.prepare('UPDATE activities SET reminded_at = ? WHERE id = ?');

  function runReminders(now = new Date()) {
    const horizon = new Date(now.getTime() + config.reminderMinutes * 60000).toISOString();
    let sent = 0;
    for (const t of dueTasks.all(horizon)) {
      const overdue = t.due_at < now.toISOString();
      const when = new Date(t.due_at).toLocaleString('ar-SA-u-ca-gregory-nu-latn', { timeZone: config.timezone || 'Asia/Riyadh', dateStyle: 'medium', timeStyle: 'short' });
      notifier.notify({
        userId: t.owner_id || t.by_id,
        type: 'task_due',
        workspaceId: t.workspace_id,
        title: overdue ? `مهمة متأخرة: ${t.text}` : `تذكير بمهمة: ${t.text}`,
        body: `الموعد: ${when}${t.contact_name ? `\nالعميل: ${t.contact_name}` : ''}`,
        link: t.contact_id ? `#contact/${t.contact_id}` : '#tasks',
      });
      markReminded.run(now.toISOString(), t.id);
      sent++;
    }
    return sent;
  }

  function housekeeping(now = new Date()) {
    const iso = now.toISOString();
    db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(iso);
    db.prepare('DELETE FROM password_resets WHERE expires_at <= ? OR used_at IS NOT NULL').run(iso);
  }

  let timer = null;
  return {
    runReminders,
    housekeeping,
    start() {
      const tick = () => { try { runReminders(); housekeeping(); } catch (e) { console.error('[scheduler]', e); } };
      tick();
      timer = setInterval(tick, 60000);
      timer.unref();
    },
    stop() { clearInterval(timer); },
  };
}
