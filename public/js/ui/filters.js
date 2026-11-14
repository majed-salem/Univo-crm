// Searchable filter controls bound to ui.F (remembered per browser).
import { ui, saveFilters, rerender } from '../state.js';
import { combo } from './combo.js';

export function filterCombo(key, allLabel, values) {
  return combo({
    id: `cb_${key}`, value: ui.F[key], cls: 'filter', placeholder: allLabel,
    options: [['all', allLabel], ...values.map((v) => [v, v])],
    onPick: (v) => { ui.F[key] = v; saveFilters(); rerender(); },
  });
}
