// Names shown on screen for stages, statuses and lists. Each workspace can rename them
// (Settings → workspace); these helpers read the current workspace and fall back to defaults.
import { data } from './state.js';
import { DEAL_STAGES, LEAD_STATUSES, stageName, statusName, sourceList, lossReasonList } from './shared/constants.js';

const settings = () => data.workspace?.settings || {};
export const stageLabel = (key) => stageName(settings(), key);
export const statusLabel = (key) => statusName(settings(), key);
export const stages = () => DEAL_STAGES.map((s) => ({ ...s, label: stageLabel(s.key) }));
export const statuses = () => LEAD_STATUSES.map((s) => ({ ...s, label: statusLabel(s.key) }));
export const sources = () => sourceList(settings());
export const lossReasons = () => lossReasonList(settings());
