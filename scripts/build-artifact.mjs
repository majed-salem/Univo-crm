// Builds the claude.ai page version of the platform into one HTML file.
// Usage: node scripts/build-artifact.mjs [output.html]   (default: dist/artifact.html)
// The page shares all interface code with the hosted version; artifact/backend.js replaces the server.
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const out = resolve(process.argv[2] || 'dist/artifact.html');
const manifest = JSON.parse(readFileSync('artifact/manifest.json', 'utf8'));
const result = await build({ entryPoints: ['artifact/entry.js'], bundle: true, format: 'iife', minify: true, write: false, target: 'es2020', charset: 'utf8', legalComments: 'none' });
const js = result.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const css = readFileSync('public/css/app.css', 'utf8');

const html = `<title>${manifest.title}</title>
<meta name="claude:viewport-fit-sides" content="cover">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@400;500;600&family=Readex+Pro:wght@500;600;700&display=swap">
<script src="https://cdnjs.cloudflare.com/ajax/libs/Chart.js/4.4.1/chart.umd.min.js"></script>
<style>
${css}
/* page build: keep the side gutters clear of phone system bars */
.top-in, .view { padding-left: max(16px, env(safe-area-inset-left, 0px)); padding-right: max(16px, env(safe-area-inset-right, 0px)); }
@media (min-width: 861px) { .top-in, .view { padding-left: max(24px, env(safe-area-inset-left, 0px)); padding-right: max(24px, env(safe-area-inset-right, 0px)); } }
</style>
<div id="root"><div class="loading">جارٍ التحميل…</div></div>
<script>document.documentElement.dir = 'rtl'; document.documentElement.lang = 'ar';</script>
<script>${js}</script>
`;
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, html);
console.info(`Built ${out} (${(html.length / 1024).toFixed(0)} KB)`);
