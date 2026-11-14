import { LEAD_STATUSES, DEAL_STAGES, label } from '../shared/constants.js';

export function leadPill(c) {
  if (c.type === 'customer') return '<span class="pill good">تحوّل لعميل</span>';
  const s = LEAD_STATUSES.find((x) => x.key === c.status) || LEAD_STATUSES[0];
  return `<span class="pill ${s.tone}">${s.label}</span>`;
}

export function dealPill(d) {
  const tone = d.stage === 'won' ? 'good' : d.stage === 'lost' ? 'bad' : d.stage === 'negotiation' ? 'warn' : 'info';
  return `<span class="pill ${tone}">${label(DEAL_STAGES, d.stage)}</span>`;
}
