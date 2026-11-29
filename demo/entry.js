// GitHub Pages demo: the full interface running with browser-only storage.
// A visitor picks who to sign in as (admin, sales manager, sales rep...). Data lives in this browser only,
// so this is for trying the platform, not for real customers. Real use: the hosted server (see README).
import { installMockRuntime, readDb, writeDb, resetDb } from './mock-runtime.js';
import { seedDemo, PEOPLE } from './seed.js';

const PERSON_KEY = 'univo-demo-person';
const root = document.getElementById('root');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function chooser() {
  root.innerHTML = `<div class="auth"><div class="auth-card">
    <div class="brand"><span class="brand-mark">ع</span>Univo CRM</div>
    <h2>نسخة تجريبية</h2>
    <div class="note">جرّب المنصة بأي دور. البيانات تجريبية وتنحفظ في متصفحك فقط، وما تنتقل لأي جهاز أو شخص ثاني.</div>
    <div style="display:flex;flex-direction:column;gap:8px">
      ${PEOPLE.map((p) => `<button class="btn" data-person="${p.id}" style="justify-content:space-between"><span>${esc(p.name)}</span><span class="rs">${esc(p.label)}</span></button>`).join('')}
    </div>
    <button class="link" id="demoReset" type="button">إعادة البيانات التجريبية من البداية</button>
  </div></div>`;
  root.querySelectorAll('[data-person]').forEach((b) => b.addEventListener('click', () => {
    sessionStorage.setItem(PERSON_KEY, b.dataset.person);
    sessionStorage.removeItem('amali-signed-out');
    location.reload();
  }));
  document.getElementById('demoReset').addEventListener('click', () => { resetDb(); localStorage.removeItem('amali-workspace'); location.reload(); });
}

function switchChip() {
  const chip = document.createElement('button');
  chip.className = 'demo-chip';
  chip.textContent = 'تجريبي · تبديل المستخدم';
  chip.addEventListener('click', () => { sessionStorage.removeItem(PERSON_KEY); location.reload(); });
  document.body.appendChild(chip);
}

(async () => {
  document.documentElement.dir = 'rtl';
  document.documentElement.lang = 'ar';
  const me = PEOPLE.find((p) => p.id === sessionStorage.getItem(PERSON_KEY));
  if (!me) { chooser(); return; }
  if (!Object.keys(readDb()).length) writeDb(seedDemo());
  installMockRuntime({ people: PEOPLE, me });
  switchChip();
  await import('../artifact/backend.js');
  await import('../public/js/main.js');
})();
