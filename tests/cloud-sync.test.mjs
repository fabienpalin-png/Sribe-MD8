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

    const foldersBase = await hashWorkspace(normalizeWorkspace({ customFolders: ['Roman', 'Voyage'], mediaFolders: ['Photos'] }));
    const resFolderDel = await mergeWorkspaces({ customFolders: ['Roman'], mediaFolders: [] }, { customFolders: ['Roman', 'Voyage'], mediaFolders: ['Photos'] }, foldersBase, { now: 1000 });
    assert.deepEqual(resFolderDel.merged.customFolders, ['Roman']);
    assert.deepEqual(resFolderDel.merged.mediaFolders, []);
    const resFolderAdd = await mergeWorkspaces({ customFolders: ['Roman'] }, { customFolders: ['Roman', 'Nouveau'] }, foldersBase, { now: 1000 });
    assert.ok(resFolderAdd.merged.customFolders.includes('Nouveau'));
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
