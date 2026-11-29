// Builds single-file versions of the interface (all code shared with the hosted version):
//   node scripts/build-artifact.mjs page [out]   claude.ai page   (default out: dist/artifact.html)
//   node scripts/build-artifact.mjs demo [out]   GitHub Pages demo (default out: dist/demo/index.html)
// The page build swaps the server for artifact/backend.js; the demo adds demo/ (browser-only data).
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const target = process.argv[2] === 'demo' ? 'demo' : 'page';
const out = resolve(process.argv[3] || (target === 'demo' ? 'dist/demo/index.html' : 'dist/artifact.html'));
const manifest = JSON.parse(readFileSync('artifact/manifest.json', 'utf8'));
const result = await build({
  entryPoints: [target === 'demo' ? 'demo/entry.js' : 'artifact/entry.js'],
  bundle: true, format: 'iife', minify: true, write: false, target: 'es2020', charset: 'utf8', legalComments: 'none',
});
const js = result.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const css = readFileSync('public/css/app.css', 'utf8');
const title = target === 'demo' ? 'Univo CRM — نسخة تجريبية' : manifest.title;

const body = `<title>${title}</title>
<meta name="claude:viewport-fit-sides" content="cover">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@400;500;600&family=Readex+Pro:wght@500;600;700&display=swap">
<script src="https://cdnjs.cloudflare.com/ajax/libs/Chart.js/4.4.1/chart.umd.min.js"></script>
<style>
${css}
/* single-file builds: keep the side gutters clear of phone system bars */
.top-in, .view { padding-left: max(16px, env(safe-area-inset-left, 0px)); padding-right: max(16px, env(safe-area-inset-right, 0px)); }
@media (min-width: 861px) { .top-in, .view { padding-left: max(24px, env(safe-area-inset-left, 0px)); padding-right: max(24px, env(safe-area-inset-right, 0px)); } }
.demo-chip { position: fixed; z-index: 95; inset-inline-end: max(12px, env(safe-area-inset-left, 0px)); bottom: calc(12px + env(safe-area-inset-bottom, 0px)); border: 1px solid var(--line); background: var(--warn-soft); color: var(--warn); border-radius: 20px; padding: 6px 12px; font: 600 12px var(--font-body); cursor: pointer; box-shadow: var(--shadow); }
@media (max-width: 860px) { .demo-chip { bottom: calc(76px + env(safe-area-inset-bottom, 0px)); } }
</style>
<div id="root"><div class="loading">جارٍ التحميل…</div></div>
<script>document.documentElement.dir = 'rtl'; document.documentElement.lang = 'ar';</script>
<script>${js}</script>
`;

// The claude.ai page adds its own document skeleton; GitHub Pages serves the file as is.
const html = target === 'demo'
  ? `<!doctype html>\n<html lang="ar" dir="rtl">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">\n<meta name="robots" content="noindex">\n</head>\n<body>\n${body}</body>\n</html>\n`
  : body;
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, html);
console.info(`Built ${target}: ${out} (${(html.length / 1024).toFixed(0)} KB)`);
