import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const app = read('src/js/app.js');
const cargo = read('src-tauri/Cargo.toml');
const lib = read('src-tauri/src/lib.rs');
let config = {};
try { config = JSON.parse(read('src-tauri/tauri.conf.json')); } catch (e) { config = {}; }

let failures = 0;
const check = (name, ok) => { if (!ok) { failures += 1; console.log('FAIL ' + name); } };

function syntaxCheck() {
  const res = spawnSync(process.execPath, ['--check', path.join(root, 'src/js/app.js')], { encoding: 'utf8' });
  check('app.js syntax', res.status === 0);
  if (res.status !== 0) console.log((res.stderr || '').trim());
}

const groups = {
  config: () => {
    check('cargo deep-link', cargo.includes('tauri-plugin-deep-link'));
    check('cargo single-instance', cargo.includes('tauri-plugin-single-instance') && cargo.includes('deep-link'));
    check('deep link scheme', Boolean(config && config.plugins && config.plugins['deep-link'] && config.plugins['deep-link'].desktop && Array.isArray(config.plugins['deep-link'].desktop.schemes) && config.plugins['deep-link'].desktop.schemes.includes('scribemd8')));
  },
  rust: () => {
    check('rust deep-link plugin', lib.includes('tauri_plugin_deep_link::init()'));
    check('rust single-instance plugin', lib.includes('tauri_plugin_single_instance::init('));
    check('rust deep link handler', lib.includes('on_open_url') && lib.includes('md8-deep-link') && lib.includes('get_current'));
    check('rust startup command', lib.includes('fn md8_deep_link_startup') && lib.includes('md8_deep_link_startup'));
  },
  js: () => {
    check('js deep link handler', app.includes('function handleCloudDeepLink(') && app.includes('function setupCloudDeepLink()'));
    check('js deep link event', app.includes('md8-deep-link') && app.includes('md8_deep_link_startup'));
    check('js deep link scheme', app.includes('scribemd8://') && app.includes('setupCloudDeepLink();'));
  }
};

const order = ['config', 'rust', 'js'];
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
  console.log('cloud-tauri: ' + failures + ' FAILURE(S)');
  process.exit(1);
}
console.log('cloud-tauri: OK');
