import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const readOpt = (rel) => { const p = path.join(root, rel); return fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : ''; };
const app = read('src/js/app.js');
const html = read('src/index.html');
const css = read('src/app.css');
const pkg = JSON.parse(read('package.json'));
const conf = JSON.parse(read('src-tauri/tauri.conf.json'));
const cargo = read('src-tauri/Cargo.toml');
const version = read('src/js/version.js');
const updatePhp = read('server/update.php');
const lib = read('src-tauri/src/lib.rs');
const updater = readOpt('src-tauri/src/update_commands.rs');

let failures = 0;
const check = (name, ok) => { if (!ok) { failures += 1; console.log('FAIL ' + name); } };

function syntaxCheck() {
  const res = spawnSync(process.execPath, ['--check', path.join(root, 'src/js/app.js')], { encoding: 'utf8' });
  check('app.js syntax', res.status === 0);
  if (res.status !== 0) console.log((res.stderr || '').trim());
}

const groups = {
  versions: () => {
    check('package version', pkg.version === '8.0.3');
    check('tauri version', conf.version === '8.0.3');
    check('cargo version', /version\s*=\s*"8\.0\.3"/.test(cargo));
    check('app version', version.includes("APP_VERSION = '8.0.3'") && version.includes("APP_BUILD = '20261230-0001'"));
    check('update fallback build', updatePhp.includes("'build' => '',"));
  },
  rust: () => {
    check('rust module declared', lib.includes('mod update_commands;'));
    check('rust command exposed', lib.includes('update_commands::md_update_install'));
    check('rust installer command', updater.includes('pub fn md_update_install') && updater.includes('curl') && updater.includes('ScribeMD-setup.exe'));
    check('rust auto restart', updater.includes('spawn_restart_helper') && updater.includes('WaitForExit') && updater.includes('Start-Process'));
  },
  ui: () => {
    check('alert markup', html.includes('id="update-alert"') && html.includes('id="update-alert-install-btn"') && html.includes('id="update-alert-close-btn"'));
    check('alert css', css.includes('.update-alert'));
    check('update card label', html.includes('>Mettre a jour<') || html.includes('>Mettre à jour<'));
  },
  logic: () => {
    check('isUpdateNewer helper', app.includes('function isUpdateNewer('));
    check('setUpdateAlert helper', app.includes('function setUpdateAlert('));
    check('dismiss state', app.includes('update_dismissed_v1') && app.includes('updateDismissed'));
    check('runUpdateInstall helper', app.includes('async function runUpdateInstall(') && app.includes("invoke('md_update_install'"));
    check('startup alert field', app.includes('updateManifest: null'));
    check('root crumbs and root drop', app.includes('Revenir à la racine') && app.includes('is-drop-root'));
  },
  check: () => {
    check('silent startup check', app.includes('checkForUpdates({ silent: true })'));
    check('check accepts options', app.includes('async function checkForUpdates(options)'));
    check('check updates alert', app.includes('setUpdateAlert(found)'));
  },
  events: () => {
    check('alert install listener', app.includes("$('update-alert-install-btn')"));
    check('alert close listener', app.includes("$('update-alert-close-btn')"));
    check('card update listener', app.includes("$('update-download-btn')"));
    check('check button wrapper', app.includes('checkForUpdates({ silent: false })'));
  }
};

const order = ['versions', 'rust', 'ui', 'logic', 'check', 'events'];
const mode = process.argv[2] || 'all';
if (mode === 'all') {
  syntaxCheck();
  for (const key of order) groups[key]();
} else {
  const idx = order.indexOf(mode);
  if (idx < 0) { console.log('unknown mode: ' + mode); process.exit(2); }
  syntaxCheck();
  for (let i = 0; i <= idx; i++) groups[order[i]]();
}
if (failures > 0) {
  console.log('update: ' + failures + ' FAILURE(S)');
  process.exit(1);
}
console.log('update: OK');
