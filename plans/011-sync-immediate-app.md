# Plan 011 - App immediate sync and conflict history

Status: DONE

## Goal
Make the desktop/web app synchronise immediately after local saves, poll the server revision every 5 seconds, wake up on online/focus/visibility changes, never drop a sync requested while another is in flight, and record document conflicts in the document's local history.

## Context
- Root client: `src/js/app.js`; label: `src/index.html`.
- Core is already in place: `cloud.js` has `client.revision()` and `mergeDocs` returns conflict entries with `{ action:'history', historyLabel, historyTitle, historyMarkdown }`.
- App history helpers exist later in the file: `loadDocHistory`, `createHistoryEntry`, `HISTORY_LIMIT`, `renderHistoryPanel`.
- `state` is created near the top; cloud helpers are around `cloudSyncNow`.
- Do not change version strings or imports.

## Files allowed
- create: `tests/cloud-sync-app.test.mjs`
- modify: `src/js/app.js`
- modify: `src/index.html`

## Out of scope
- Version bump, installer build, deployment, server files.

## Steps

### [x] Step 1 - Add immediate sync core and state

- File: `src/js/app.js` (modify), `tests/cloud-sync-app.test.mjs` (create)
- Change: In the `state` object, replace:
```js
  cloudSyncing: false,
  cloudSyncTimer: null,
  cloudStatusOverride: null,
```
with:
```js
  cloudSyncing: false,
  cloudSyncTimer: null,
  cloudSyncDebounce: null,
  cloudSyncQueued: false,
  cloudDirty: false,
  cloudApplying: false,
  cloudStatusOverride: null,
```
In `loadSettings()`, immediately after the line `state.cloudConfig = await loadCloudConfig();`, add:
```js
  state.cloudDirty = Boolean(state.cloudConfig.token);
  state.cloudSyncQueued = false;
```
In `cloudDisconnect()`, after `cfg.lastError = '';`, add:
```js
  state.cloudDirty = false;
  state.cloudSyncQueued = false;
```
Insert these helpers immediately before the line `async function cloudSyncNow(options) {`:
```js
function markCloudDirty() {
  if (state.cloudApplying) return;
  const cfg = state.cloudConfig || {};
  if (!cfg.url || !cfg.token) return;
  state.cloudDirty = true;
  if (state.cloudSyncing) {
    state.cloudSyncQueued = true;
    return;
  }
  if (cfg.autoSync) scheduleCloudSync('local');
}

function scheduleCloudSync(reason) {
  const cfg = state.cloudConfig || {};
  if (!cfg.url || !cfg.token || !cfg.autoSync) return;
  if (state.cloudSyncDebounce) clearTimeout(state.cloudSyncDebounce);
  state.cloudSyncDebounce = setTimeout(function () {
    state.cloudSyncDebounce = null;
    cloudSyncNow({ silent: true, force: true, reason: reason || 'auto' });
  }, 600);
}

async function applyCloudConflictHistory(conflicts) {
  const list = Array.isArray(conflicts) ? conflicts : [];
  for (const conflict of list) {
    if (!conflict || conflict.kind !== 'doc' || conflict.action !== 'history') continue;
    if (!conflict.id || typeof conflict.historyMarkdown !== 'string') continue;
    const label = conflict.historyLabel || 'Conflit de synchronisation';
    let history = [];
    try {
      const parsed = JSON.parse(await storage.getSetting('doc_history_' + conflict.id, '[]'));
      if (Array.isArray(parsed)) history = parsed;
    } catch (e) { history = []; }
    const exists = history.some(function (entry) {
      return entry && entry.label === label && entry.markdown === conflict.historyMarkdown;
    });
    if (!exists) {
      history.unshift(createHistoryEntry(label, conflict.historyMarkdown, conflict.historyTitle || conflict.title || 'Sans titre'));
      history.sort(function (a, b) { return (b.ts || 0) - (a.ts || 0); });
      await storage.setSetting('doc_history_' + conflict.id, JSON.stringify(history.slice(0, HISTORY_LIMIT)));
    }
    if (state.current && state.current.id === conflict.id) {
      state.docHistory = await loadDocHistory(conflict.id);
      if (state.leftTab === 'history') renderHistoryPanel();
    }
  }
}

```
Replace the entire `async function cloudSyncNow(options)` function with:
```js
async function cloudSyncNow(options) {
  const opts = options || {};
  const cfg = state.cloudConfig;
  const force = opts.force !== false;
  if (state.cloudSyncing) {
    state.cloudSyncQueued = true;
    if (!opts.silent) cloudSetStatus('Synchronisation déjà en cours…', 'busy');
    return null;
  }
  if (!cfg.url || !cfg.token) {
    if (!opts.silent) cloudSetStatus('Connectez-vous à un serveur avant de synchroniser.', 'error');
    renderCloudPanel();
    return null;
  }
  state.cloudSyncing = true;
  renderCloudPanel();
  try {
    const client = createCloudClient(cfg);
    if (!force && !state.cloudDirty) {
      const remoteRevision = await client.revision();
      if (Number(remoteRevision) === Number(cfg.revision || 0)) return null;
    }
    if (!opts.silent) cloudSetStatus('Synchronisation en cours…', 'busy');
    const local = await buildLocalWorkspace();
    let baseline = { docs: {}, images: {}, files: {} };
    try {
      const raw = JSON.parse(await storage.getSetting('cloud_baseline_v1', '{}'));
      if (raw && typeof raw === 'object') baseline = raw;
    } catch (e) { baseline = { docs: {}, images: {}, files: {} }; }
    const result = await client.syncOnce(local, baseline, {});
    state.cloudApplying = true;
    try {
      await applyCloudWorkspace(result.merged);
    } finally {
      state.cloudApplying = false;
    }
    await applyCloudConflictHistory(result.conflicts || []);
    await storage.setSetting('cloud_baseline_v1', JSON.stringify(result.baseline));
    cfg.revision = result.revision;
    cfg.lastSyncAt = Date.now();
    cfg.lastError = '';
    state.cloudDirty = false;
    await persistCloudConfig();
    const conflictCount = (result.conflicts || []).length;
    cloudSetStatus('Synchronisé — ' + new Date(cfg.lastSyncAt).toLocaleTimeString('fr-FR') +
      (conflictCount ? ' · ' + conflictCount + ' conflit(s) conservé(s) dans l\'historique' : ''), conflictCount ? 'warn' : 'ok');
    renderCloudPanel();
    return result;
  } catch (error) {
    cfg.lastError = String(error && error.message ? error.message : error);
    await persistCloudConfig();
    if (!opts.silent) cloudSetStatus('Échec de la synchronisation : ' + cfg.lastError, 'error');
    renderCloudPanel();
    return null;
  } finally {
    state.cloudSyncing = false;
    if (state.cloudSyncQueued) {
      state.cloudSyncQueued = false;
      setTimeout(function () { cloudSyncNow({ silent: true, force: true }); }, 100);
    }
    renderCloudPanel();
  }
}
```
Replace `stopCloudAutoSync()` and `setupCloudAutoSync()` with:
```js
function stopCloudAutoSync() {
  if (state.cloudSyncTimer) {
    clearInterval(state.cloudSyncTimer);
    state.cloudSyncTimer = null;
  }
  if (state.cloudSyncDebounce) {
    clearTimeout(state.cloudSyncDebounce);
    state.cloudSyncDebounce = null;
  }
}

function setupCloudAutoSync() {
  stopCloudAutoSync();
  const cfg = state.cloudConfig || {};
  if (!cfg.autoSync || !cfg.token) return;
  state.cloudSyncTimer = setInterval(function () {
    if (typeof document !== 'undefined' && document.hidden) return;
    const current = state.cloudConfig || {};
    if (current.autoSync && current.token && !state.cloudSyncing) cloudSyncNow({ silent: true, force: false });
  }, 5000);
}
```
Create `tests/cloud-sync-app.test.mjs`:
```js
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
    check('conflict status wording', app.includes('conservé(s) dans l\'historique'));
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
```
- VERIFY: `node tests/cloud-sync-app.test.mjs sync` -> expected: `cloud-sync-app: OK`

### [x] Step 2 - Hook local mutations and wake-up events

- File: `src/js/app.js` (modify), `src/index.html` (modify)
- Change: In `refreshDocs()` add `markCloudDirty();` after `updateLibraryCounts();`. In `persistDocFolders()` and `persistMediaFolders()` add `markCloudDirty();` after the last `await storage.setSetting(...)` line.
In `importImageFile`, add `markCloudDirty();` after `await ensureImagesLoaded();`. In `importAttachmentFile`, add `markCloudDirty();` after `await ensureAttachmentsLoaded();`.
In `startInlineImageRename` and `startInlineAttachmentRename`, add `markCloudDirty();` immediately after their successful `storage.updateImageMeta(meta.id, { name: name })` / `storage.updateAttachmentMeta(meta.id, { name: name })` calls.
In `handleImageLibraryClick`, add `markCloudDirty();` immediately after `await storage.deleteImage(id);`. In `handleFileLibraryClick`, add `markCloudDirty();` immediately after `await storage.deleteAttachment(id);`.
In `handleMediaFolderChange` and `moveMediaItemToFolder`, add `markCloudDirty();` just before their final `await renderImagesPanel();` call.
In `bindCloudEvents`, replace the `window.addEventListener('online', ...)` block with:
```js
  window.addEventListener('online', function () {
    const cfg = state.cloudConfig || {};
    if (cfg.autoSync && cfg.token && !state.cloudSyncing) cloudSyncNow({ silent: true, force: true });
  });
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) return;
    const cfg = state.cloudConfig || {};
    if (cfg.autoSync && cfg.token && !state.cloudSyncing) cloudSyncNow({ silent: true, force: false });
  });
  window.addEventListener('focus', function () {
    const cfg = state.cloudConfig || {};
    if (cfg.autoSync && cfg.token && !state.cloudSyncing) cloudSyncNow({ silent: true, force: false });
  });
```
In `src/index.html`, replace `Synchronisation automatique (toutes les 60 s)` with `Synchronisation automatique (toutes les 5 s)`.
- VERIFY: `node tests/cloud-sync-app.test.mjs hooks` -> expected: `cloud-sync-app: OK`

### [x] Step 3 - Run all app sync checks

- File: `tests/cloud-sync-app.test.mjs` (modify, no change needed)
- Change: No source change. Run the full app-sync check suite.
- VERIFY: `node tests/cloud-sync-app.test.mjs` -> expected: `cloud-sync-app: OK`

## Definition of done
- [x] Local changes set `cloudDirty` and schedule a debounced sync after 600 ms.
- [x] Auto-sync polls `client.revision()` every 5 s and runs a full sync only when the server revision changed or local content is dirty.
- [x] Online, visibility and focus events trigger a sync immediately.
- [x] In-flight syncs queue a follow-up sync.
- [x] Conflict history entries are inserted in the document's local history.
- [x] `node tests/cloud-sync-app.test.mjs` prints `cloud-sync-app: OK`.

## Blockers
(empty - the executor fills this section)
