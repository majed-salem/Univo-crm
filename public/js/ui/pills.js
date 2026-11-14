import { LEAD_STATUSES } from '../shared/constants.js';
import { stageLabel, statusLabel } from '../labels.js';

export function leadPill(c) {
  if (c.type === 'customer') return '<span class="pill good">عميل</span>';
  const s = LEAD_STATUSES.find((x) => x.key === c.status) || LEAD_STATUSES[0];
  return `<span class="pill ${s.tone}">${statusLabel(s.key)}</span>`;
}

export function dealPill(d) {
  const tone = d.stage === 'won' ? 'good' : d.stage === 'lost' ? 'bad' : d.stage === 'negotiation' ? 'warn' : 'info';
  return `<span class="pill ${tone}">${stageLabel(d.stage)}</span>`;
}

/** Record type badge used in search results: makes "lead / customer / deal / task" obvious. */
export function typeBadge(kind) {
  const map = { lead: ['ليد', 'info'], customer: ['عميل', 'good'], deal: ['صفقة', 'acc'], task: ['مهمة', 'warn'], activity: ['نشاط', ''] };
  const [text, tone] = map[kind] || [kind, ''];
  return `<span class="pill type ${tone}">${text}</span>`;
}
