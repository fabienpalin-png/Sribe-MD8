# Plan 010 - Sync core: revision check and conflict history

Status: DONE

## Goal
Add a cheap server revision check to `sync.php`, expose it in the cloud client, and change conflict handling so the conflicting document version is preserved in sync metadata for history instead of creating a duplicate document.

## Context
- Server: `server/sync.php`. Client: `src/js/cloud.js`.
- Existing merge (`mergeWorkspaces`) currently creates a duplicate `doc_conflict_*` for document conflicts.
- New behavior: for document conflicts, keep the chosen document and emit a conflict entry `{ kind:'doc', id, action:'history', historyLabel, historyTitle, historyMarkdown }`. The app (next plan) stores this entry in the document history.
- Existing `tests/prototype.test.mjs` cloud conflict test must be updated.

## Files allowed
- create: `tests/cloud-sync.test.mjs`
- modify: `server/sync.php`
- modify: `src/js/cloud.js`
- modify: `tests/prototype.test.mjs`

## Out of scope
- App scheduling/UI, server release, deployment.

## Steps

### [x] Step 1 - Add revision endpoint and client method

- File: `server/sync.php` (modify), `src/js/cloud.js` (modify), `tests/cloud-sync.test.mjs` (create)
- Change: In `server/sync.php`, after the `if (!md8_touch_device(...)) { ... }` block and before `if ($action === 'pull')`, insert:
```php
    if ($action === 'revision') {
        $stmt = $pdo->prepare('SELECT revision FROM md8_workspaces WHERE user_id = ? LIMIT 1');
        $stmt->execute([$userId]);
        $revision = $stmt->fetchColumn();
        md8_json_response(200, ['ok' => true, 'revision' => $revision === false ? 0 : (int) $revision]);
    }
```
In `src/js/cloud.js`, insert this method immediately after the `health()` method (and before `async login`):
```js
    async revision() {
      const response = await requestJson(base + '/sync.php?action=revision', {
        method: 'POST',
        headers: headers({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ deviceId: cfg.deviceId || '' })
      });
      const payload = await readJsonResponse(response);
      if (!response.ok || !payload || payload.ok === false) {
        const message = (payload && (payload.error || payload.message)) || ('Synchronisation indisponible (HTTP ' + response.status + ').');
        throw cloudError('CLOUD_REVISION', message, { status: response.status, payload: payload });
      }
      return Number(payload.revision) || 0;
    },

```
Create `tests/cloud-sync.test.mjs`:
```js
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCloudClient, normalizeWorkspace, hashWorkspace, mergeWorkspaces } from '../src/js/cloud.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let failures = 0;
function fail(name, error) {
  failures += 1;
  console.log('FAIL ' + name + ': ' + (error && error.message ? error.message : error));
}
function syncDoc(id, title, markdown, extra) {
  return Object.assign({ id, title, markdown, createdAt: 100, updatedAt: 100, deletedAt: null, pinned: false, folder: '' }, extra || {});
}

async function runRevision() {
  try {
    const php = fs.readFileSync(path.join(root, 'server/sync.php'), 'utf8');
    assert.ok(php.includes("action === 'revision'"));
    const calls = [];
    const mockFetch = async (url, options) => {
      calls.push({ url, method: options.method, headers: options.headers, body: JSON.parse(options.body || '{}') });
      if (url.includes('/sync.php?action=revision')) {
        return new Response(JSON.stringify({ ok: true, revision: 12 }), { status: 200 });
      }
      return new Response('{}', { status: 404 });
    };
    const client = createCloudClient({ url: 'https://cloud.test/md8', token: 'tok', deviceId: 'dev_1' }, mockFetch);
    const revision = await client.revision();
    assert.equal(revision, 12);
    assert.equal(calls[0].url, 'https://cloud.test/md8/sync.php?action=revision');
    assert.equal(calls[0].body.deviceId, 'dev_1');
    assert.equal(calls[0].headers.Authorization, 'Bearer tok');
  } catch (error) { fail('revision', error); }
}

async function runMerge() {
  try {
    const baseDoc = syncDoc('doc_a', 'A', 'base');
    const baseHashes = await hashWorkspace(normalizeWorkspace({ docs: [baseDoc] }));
    const local = syncDoc('doc_a', 'A', 'modifie local', { updatedAt: 200 });
    const remote = syncDoc('doc_a', 'A', 'modifie distant', { updatedAt: 300 });
    const res = await mergeWorkspaces({ docs: [local] }, { docs: [remote] }, baseHashes, { now: 1700000000000 });
    assert.equal(res.merged.docs.length, 1);
    assert.equal(res.merged.docs[0].id, 'doc_a');
    assert.equal(res.merged.docs[0].markdown, 'modifie distant');
    assert.equal(res.conflicts.length, 1);
    assert.equal(res.conflicts[0].action, 'history');
    assert.equal(res.conflicts[0].historyMarkdown, 'modifie local');
    assert.ok(res.conflicts[0].historyLabel.includes('Version locale'));
    assert.equal(res.stats.docsConflicts, 1);

    const noBaseLocal = syncDoc('doc_b', 'B', 'local', { updatedAt: 300 });
    const noBaseRemote = syncDoc('doc_b', 'B', 'remote', { updatedAt: 200 });
    const resNoBase = await mergeWorkspaces({ docs: [noBaseLocal] }, { docs: [noBaseRemote] }, { docs: {}, images: {}, files: {} }, { now: 1000 });
    assert.equal(resNoBase.merged.docs.length, 1);
    assert.equal(resNoBase.merged.docs[0].markdown, 'local');
    assert.equal(resNoBase.conflicts[0].action, 'history');
    assert.equal(resNoBase.conflicts[0].historyMarkdown, 'remote');
    assert.ok(resNoBase.conflicts[0].historyLabel.includes('Version serveur'));
  } catch (error) { fail('merge', error); }
}

const mode = process.argv[2] || 'all';
if (mode === 'revision' || mode === 'all') await runRevision();
if (mode === 'merge' || mode === 'all') await runMerge();
if (mode === 'revision' || mode === 'merge') {
  if (mode === 'revision' || mode === 'merge') { /* group modes run above */ }
}
if (failures > 0) {
  console.log('cloud-sync: ' + failures + ' FAILURE(S)');
  process.exit(1);
}
console.log('cloud-sync: OK');
```
- VERIFY: `node tests/cloud-sync.test.mjs revision` -> expected: `cloud-sync: OK`

### [x] Step 2 - Replace document conflict copies with history entries

- File: `src/js/cloud.js` (modify), `tests/prototype.test.mjs` (modify)
- Change: In `src/js/cloud.js` inside `mergeDocs`, replace the conflict branch:
```js
          if (lActive && rActive) {
            const copy = Object.assign({}, L, {
              id: makeId('doc'),
              title: (L.title || 'Sans titre') + ' — version locale ' + stamp,
              createdAt: now,
              updatedAt: now,
              deletedAt: null,
              pinned: false
            });
            merged.push(copy);
            conflicts.push({ kind: 'doc', id: id, title: L.title || 'Sans titre', action: 'copy', copyId: copy.id });
            chosen = R;
          } else if (lActive && !rActive) {
```
with:
```js
          if (lActive && rActive) {
            conflicts.push({
              kind: 'doc', id: id, title: L.title || 'Sans titre', action: 'history',
              historyLabel: 'Version locale (conflit de synchronisation)',
              historyTitle: L.title || 'Sans titre',
              historyMarkdown: L.markdown || ''
            });
            chosen = R;
          } else if (lActive && !rActive) {
```
Then replace the no-base conflict branch:
```js
      } else {
        // Premier sync sans base : on garde le plus recent et on preserve l'autre.
        stats.docsConflicts += 1;
        const lNewer = (Number(L.updatedAt) || 0) >= (Number(R.updatedAt) || 0);
        chosen = lNewer ? L : R;
        const other = lNewer ? R : L;
        if (other.deletedAt == null) {
          const copy = Object.assign({}, other, {
            id: makeId('doc'),
            title: (other.title || 'Sans titre') + ' — version locale ' + stamp,
            createdAt: now,
            updatedAt: now,
            deletedAt: null,
            pinned: false
          });
          merged.push(copy);
        }
        conflicts.push({ kind: 'doc', id: id, title: chosen.title || 'Sans titre', action: 'copy' });
      }
```
with:
```js
      } else {
        // Premier sync sans base : on garde le plus recent et on conserve l'autre dans l'historique.
        stats.docsConflicts += 1;
        const lNewer = (Number(L.updatedAt) || 0) >= (Number(R.updatedAt) || 0);
        chosen = lNewer ? L : R;
        const other = lNewer ? R : L;
        if (other.deletedAt == null) {
          conflicts.push({
            kind: 'doc', id: id, title: chosen.title || 'Sans titre', action: 'history',
            historyLabel: lNewer ? 'Version serveur (conflit de synchronisation)' : 'Version locale (conflit de synchronisation)',
            historyTitle: other.title || 'Sans titre',
            historyMarkdown: other.markdown || ''
          });
        } else {
          conflicts.push({ kind: 'doc', id: id, title: chosen.title || 'Sans titre', action: 'keep-local' });
        }
      }
```
In `tests/prototype.test.mjs`, replace the existing conflict checks:
```js
const resConflict = await mergeWorkspaces({ docs: [localA] }, { docs: [remoteA] }, baseHashes, { now: 1700000000000, makeId: () => 'doc_copy_1' });
check('cloud merge conflict keeps remote + local copy', resConflict.merged.docs.length === 2 && resConflict.merged.docs.some(d => d.id === 'doc_a' && d.markdown === 'modifie distant') && resConflict.merged.docs.some(d => d.id === 'doc_copy_1' && d.markdown === 'modifie local' && d.title.includes('version locale')));
check('cloud merge conflict reported', resConflict.conflicts.length === 1 && resConflict.stats.docsConflicts === 1);
```
with:
```js
const resConflict = await mergeWorkspaces({ docs: [localA] }, { docs: [remoteA] }, baseHashes, { now: 1700000000000 });
check('cloud merge conflict keeps remote + local history', resConflict.merged.docs.length === 1 && resConflict.merged.docs[0].id === 'doc_a' && resConflict.merged.docs[0].markdown === 'modifie distant');
check('cloud merge conflict history entry', resConflict.conflicts.length === 1 && resConflict.conflicts[0].action === 'history' && resConflict.conflicts[0].historyMarkdown === 'modifie local' && resConflict.conflicts[0].historyLabel.includes('Version locale'));
check('cloud merge conflict reported', resConflict.stats.docsConflicts === 1);
```
- VERIFY: `node tests/cloud-sync.test.mjs merge` -> expected: `cloud-sync: OK`

### [x] Step 3 - Run all sync-core checks

- File: `tests/cloud-sync.test.mjs` (modify, no change needed)
- Change: No source change. Run all cloud-sync and prototype checks.
- VERIFY: `node tests/cloud-sync.test.mjs` -> expected: `cloud-sync: OK`

## Definition of done
- [x] `sync.php?action=revision` returns the current revision cheaply.
- [x] `createCloudClient().revision()` calls the endpoint with the device id.
- [x] Document conflicts no longer create `doc_conflict_*` copies; they carry history metadata.
- [x] Tests pass with `cloud-sync: OK`.

## Blockers
(empty - the executor fills this section)
