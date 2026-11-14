// Chart.js wrappers that read colors from the CSS tokens so charts follow light and dark mode.
import { money, moneyShort } from '../lib/format.js';

let charts = [];
const tok = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const palette = () => ['--c1', '--c2', '--c3', '--c4', '--c5', '--c6'].map(tok);

/** Destroys charts, except those drawn on the canvases listed in `keep` (e.g. a dialog's preview). */
export function destroyCharts(keep = []) {
  charts = charts.filter((c) => {
    if (keep.includes(c.canvas?.id) && c.canvas?.isConnected) return true;
    try { c.destroy(); } catch { /* already gone */ }
    return false;
  });
}
export function destroyChart(canvasId) {
  charts = charts.filter((c) => { if (c.canvas?.id !== canvasId) return true; try { c.destroy(); } catch { /* gone */ } return false; });
}

function base(opts) {
  if (!window.Chart) return null;
  Chart.defaults.font.family = tok('--font-body');
  Chart.defaults.color = tok('--muted');
  Chart.defaults.borderColor = tok('--line');
  const fmt = (v) => (opts.money ? moneyShort(v) : Number(v).toLocaleString('en-US'));
  return {
    fmt,
    options: {
      responsive: true, maintainAspectRatio: false,
      animation: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? false : { duration: 300 },
      plugins: {
        legend: { display: false, rtl: true, labels: { boxWidth: 10, boxHeight: 10, usePointStyle: true } },
        tooltip: { rtl: true, callbacks: { label: (ctx) => ` ${ctx.dataset.label ? `${ctx.dataset.label}: ` : ''}${opts.money ? money(ctx.raw) : fmt(ctx.raw)}` } },
      },
    },
  };
}

/** sets: [{ label, data, color: index into palette }] */
export function barChart(canvasId, labels, sets, opts = {}) {
  const el = document.getElementById(canvasId);
  const b = base(opts);
  if (!el || !b) return;
  const p = palette();
  const valueAxis = opts.horizontal ? 'x' : 'y';
  const catAxis = opts.horizontal ? 'y' : 'x';
  const options = {
    ...b.options,
    indexAxis: opts.horizontal ? 'y' : 'x',
    scales: {
      [valueAxis]: { beginAtZero: true, grid: { color: tok('--line') }, ticks: { callback: (v) => b.fmt(v), precision: 0 }, reverse: !!opts.horizontal },
      [catAxis]: { grid: { display: false }, reverse: !opts.horizontal },
    },
  };
  options.plugins.legend.display = sets.length > 1;
  charts.push(new Chart(el, {
    type: opts.line ? 'line' : 'bar',
    data: {
      labels,
      datasets: sets.map((s) => ({
        label: s.label, data: s.data,
        backgroundColor: opts.line ? `${p[s.color]}22` : p[s.color], borderColor: p[s.color],
        borderWidth: opts.line ? 2 : 0, borderRadius: 4, maxBarThickness: 38, fill: !!opts.line, tension: 0.3, pointRadius: opts.line ? 3 : 0,
      })),
    },
    options,
  }));
}

export function doughnut(canvasId, labels, values, opts = {}) {
  const el = document.getElementById(canvasId);
  const b = base(opts);
  if (!el || !b) return;
  const p = palette();
  b.options.plugins.legend.display = true;
  b.options.plugins.legend.position = 'right';
  const colors = opts.colors ? opts.colors.map(tok) : labels.map((_, i) => p[i % p.length]);
  charts.push(new Chart(el, { type: 'doughnut', data: { labels, datasets: [{ data: values, backgroundColor: colors, borderColor: tok('--surface'), borderWidth: 2 }] }, options: { ...b.options, cutout: '62%' } }));
}

/** Renders the chart description a report returns ({ type, labels, sets, money }). */
export function drawReportChart(canvasId, c) {
  if (!c) return;
  if (c.type === 'doughnut') doughnut(canvasId, c.labels, c.sets[0].data, { money: c.money, colors: c.sets[0].colors });
  else barChart(canvasId, c.labels, c.sets, { money: c.money, horizontal: c.type === 'hbar', line: c.type === 'line' });
}
