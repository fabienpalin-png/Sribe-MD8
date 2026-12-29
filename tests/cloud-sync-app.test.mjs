import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const app = fs.readFileSync(path.join(root, 'src/js/app.js'), 'utf8');
const html = fs.readFileSync(path.join(root, 'src/index.html'), 'utf8');
let failures = 0;
const check = (name, ok) => { if (!ok) { failures += 1; console.log('FAIL ' + name); } };

function syntaxCheck() {
  const res = spawnSync(process.execPath, ['--check', path.join(root, 'src/js/app.js')], { encoding: 'utf8' });
  check('app.js syntax', res.status === 0);
  if (res.status !== 0) console.log((res.stderr || '').trim());
}

const groups = {
  sync: () => {
    check('sync state', app.includes('cloudSyncDebounce: null') && app.includes('cloudSyncQueued: false') && app.includes('cloudDirty: false') && app.includes('cloudApplying: false'));
    check('dirty helper', app.includes('function markCloudDirty()'));
    check('debounced schedule', app.includes('function scheduleCloudSync(reason)') && app.includes("cloudSyncNow({ silent: true, force: true, reason: reason || 'auto' })"));
    check('revision check', app.includes('await client.revision()') && app.includes('force: false'));
    check('conflict history helper', app.includes('async function applyCloudConflictHistory(conflicts)') && app.includes('conflict.action !== \'history\''));
    check('polling interval 5s', app.includes('}, 5000);'));
    check('startup dirty', app.includes('state.cloudDirty = Boolean(state.cloudConfig.token);'));
  },
  hooks: () => {
    const calls = (app.match(/markCloudDirty\(\);/g) || []).length;
    check('mutation hooks', calls >= 8);
    check('visibility listener', app.includes("document.addEventListener('visibilitychange'"));
    check('focus listener', app.includes("window.addEventListener('focus'"));
    check('auto sync label', html.includes('toutes les 5 s'));
    check('conflict status wording', app.includes("conservé(s) dans l\\'historique"));
  }
};

const mode = process.argv[2] || 'all';
syntaxCheck();
if (mode === 'all' || mode === 'sync') groups.sync();
if (mode === 'all' || mode === 'hooks') groups.hooks();
if (failures > 0) {
  console.log('cloud-sync-app: ' + failures + ' FAILURE(S)');
  process.exit(1);
}
console.log('cloud-sync-app: OK');
