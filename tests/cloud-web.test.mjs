import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const app = read('src/js/app.js');
const html = read('src/index.html');
const css = read('src/app.css');

let failures = 0;
const check = (name, ok) => { if (!ok) { failures += 1; console.log('FAIL ' + name); } };

function syntaxCheck() {
  const res = spawnSync(process.execPath, ['--check', path.join(root, 'src/js/app.js')], { encoding: 'utf8' });
  check('app.js syntax', res.status === 0);
  if (res.status !== 0) console.log((res.stderr || '').trim());
}

const groups = {
  html: () => {
    check('web banner exists', html.includes('id="web-local-banner"'));
    check('web banner buttons', html.includes('id="web-banner-login-btn"') && html.includes('id="web-banner-install-btn"') && html.includes('id="web-banner-export-btn"'));
    check('web banner text', html.includes('Vos données sont enregistrées dans ce navigateur') && html.includes('serveur bêta-test'));
    check('web banner css', css.includes('.web-banner'));
  },
  js: () => {
    check('render web banner function', app.includes('function renderWebBanner()'));
    check('render cloud panel calls banner', app.includes('renderWebBanner();'));
    check('login modal function', app.includes('function openCloudLoginModal()'));
    check('modal fields', app.includes('modal-cloud-email') && app.includes('modal-cloud-request-btn') && app.includes('modal-cloud-link') && app.includes('modal-cloud-connect-btn'));
    check('web disconnect warning', app.includes('Se déconnecter et effacer le cache ?') && app.includes('Exporter une sauvegarde (JSON)'));
    check('web disconnect clears cache', app.includes('localStorage.clear()') && app.includes('caches.keys()') && app.includes('window.location.reload()'));
    check('desktop disconnect clears db', app.includes('storage.clearAll()') && app.includes('confirmDisconnectDialog'));
    check('first connect auto sync', app.includes('cfg.autoSync = true;') && app.includes('Synchronisation automatique lancée') && !app.includes('Cliquez sur Synchroniser pour lancer la synchronisation'));
    check('connect always syncs', (app.match(/cloudSyncNow\(\{ silent: false \}\);/g) || []).length >= 2);
  },
  events: () => {
    check('banner listeners', app.includes("$('web-banner-login-btn')") && app.includes("$('web-banner-install-btn')") && app.includes("$('web-banner-export-btn')"));
    check('banner login opens modal', app.includes("addEventListener('click', openCloudLoginModal)"));
    check('banner export action', app.includes("addEventListener('click', exportAllData)"));
  }
};

const order = ['html', 'js', 'events'];
const mode = process.argv[2] || 'all';
if (mode === 'all') {
  syntaxCheck();
  for (const key of order) groups[key]();
} else {
  const idx = order.indexOf(mode);
  if (idx < 0) {
    console.log('unknown mode: ' + mode);
    process.exit(2);
  }
  syntaxCheck();
  for (let i = 0; i <= idx; i++) groups[order[i]]();
}
if (failures > 0) {
  console.log('cloud-web: ' + failures + ' FAILURE(S)');
  process.exit(1);
}
console.log('cloud-web: OK');
