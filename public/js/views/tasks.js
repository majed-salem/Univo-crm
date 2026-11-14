import { esc, icon } from '../lib/dom.js';
import { fmtDateTime } from '../lib/format.js';
import { inRange } from '../lib/dates.js';
import { ui, data, contact, userName } from '../state.js';
import { onClick } from '../actions.js';
import { rangeControl, resolved } from '../ui/daterange.js';
import { taskForm, deleteRecord } from '../ui/records.js';
import { confirmClick } from '../ui/modal.js';

function taskRow(a, now, endToday) {
  const c = contact(a.contactId);
  const due = !a.dueAt ? '' : a.done ? `<span class="pill">${fmtDateTime(a.dueAt)}</span>`
    : a.dueAt < now ? `<span class="pill bad">متأخرة · ${fmtDateTime(a.dueAt)}</span>`
      : a.dueAt <= endToday ? `<span class="pill warn">اليوم ${fmtDateTime(a.dueAt).split('، ')[1]}</span>`
        : `<span class="pill info">${fmtDateTime(a.dueAt)}</span>`;
  return `<div class="row" style="cursor:default">
    <input type="checkbox" class="chk" data-act="toggleTask" data-id="${a.id}" ${a.done ? 'checked' : ''} aria-label="إنجاز المهمة">
    <div class="grow"><div class="rt ${a.done ? 'done-t' : ''}">${esc(a.text)}</div>
      <div class="rs">${c ? `<a href="#" data-act="openRecord" data-type="contact" data-id="${c.id}" style="color:inherit">${esc(c.name)}</a> · ` : ''}${esc(userName(a.ownerId))}</div></div>
    ${due}
    <button class="iconbtn need-edit" data-act="editTask" data-id="${a.id}" aria-label="تعديل">${icon('edit', 16)}</button>
    <button class="iconbtn" data-act="deleteTask" data-id="${a.id}" aria-label="حذف">${icon('trash', 16)}</button>
  </div>`;
}

export function render() {
  const now = new Date().toISOString();
  const end = new Date(); end.setHours(23, 59, 59, 999);
  const endToday = end.toISOString();
  const range = resolved('tasks');
  const all = data.activities.filter((a) => a.kind === 'task' && (range.from || range.to ? inRange(a.dueAt, range) : true));
  const groups = {
    open: all.filter((a) => !a.done),
    overdue: all.filter((a) => !a.done && a.dueAt && a.dueAt < now),
    today: all.filter((a) => !a.done && a.dueAt && a.dueAt >= now && a.dueAt <= endToday),
    upcoming: all.filter((a) => !a.done && (!a.dueAt || a.dueAt > endToday)),
    done: all.filter((a) => a.done),
  };
  const tabs = [['open', 'المفتوحة'], ['overdue', 'المتأخرة'], ['today', 'اليوم'], ['upcoming', 'القادمة'], ['done', 'المنجزة']];
  const list = [...(groups[ui.F.taskTab] || [])].sort((a, b) => (a.dueAt || '9').localeCompare(b.dueAt || '9'));
  return `<div class="toolbar"><span class="rs">الموعد خلال:</span>${rangeControl('tasks')}<span class="grow"></span><button class="btn pri need-edit" data-act="newTask">مهمة جديدة</button></div>
  <div class="tabs">${tabs.map((t) => `<button data-act="setF" data-k="taskTab" data-v="${t[0]}" aria-pressed="${ui.F.taskTab === t[0]}">${t[1]}<span class="c num">${groups[t[0]].length}</span></button>`).join('')}</div>
  <div class="panel"><div class="panel-b list">${list.map((a) => taskRow(a, now, endToday)).join('') || '<div class="empty">لا توجد مهام في هذا القسم</div>'}</div></div>`;
}

onClick({
  editTask(el) { const a = data.activities.find((x) => x.id === el.dataset.id); if (a) taskForm({}, a); },
  deleteTask(el) { confirmClick(el, () => deleteRecord('activities', el.dataset.id), 'تأكيد؟'); },
});
