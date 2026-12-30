// ScribeMD 8 - synchronisation cloud local-first (logique pure + client HTTP).
// Le document reste la source locale ; la synchronisation fusionne a trois points
// (base locale, etat local, etat distant) et preserve les conflits par une copie locale.

import { loginField } from './cloud-auth.js?v=8.0.3i';

export function normalizeServerUrl(value) {
  let url = String(value == null ? '' : value).trim();
  if (!url) return '';
  url = url.replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(url)) url = 'https://' + url;
  return url;
}

export function normalizeFolderPath(value) {
  return String(value == null ? '' : value).split('/').map(function (part) { return part.trim(); }).filter(Boolean).join('/');
}

export function emptyWorkspace() {
  return { docs: [], images: [], files: [], customFolders: [], mediaFolders: [] };
}

export function normalizeWorkspace(data) {
  const source = data && typeof data === 'object' ? data : {};
  const list = function (value) { return Array.isArray(value) ? value.slice() : []; };
  const folders = function (value) {
    const seen = {};
    return list(value).map(normalizeFolderPath).filter(function (path) {
      if (!path || seen[path]) return false;
      seen[path] = true;
      return true;
    });
  };
  return {
    docs: list(source.docs).filter(function (doc) { return doc && doc.id; }).map(function (doc) {
      return Object.assign({}, doc, { folder: normalizeFolderPath(doc.folder || '') });
    }),
    images: list(source.images).filter(function (item) { return item && item.id; }).map(function (item) {
      return Object.assign({}, item, { folder: normalizeFolderPath(item.folder || '') });
    }),
    files: list(source.files).filter(function (item) { return item && item.id; }).map(function (item) {
      return Object.assign({}, item, { folder: normalizeFolderPath(item.folder || '') });
    }),
    customFolders: folders(source.customFolders),
    mediaFolders: folders(source.mediaFolders)
  };
}

export async function sha256Hex(value) {
  const text = String(value == null ? '' : value);
  if (typeof crypto !== 'undefined' && crypto.subtle && typeof TextEncoder !== 'undefined') {
    const bytes = new TextEncoder().encode(text);
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest)).map(function (b) { return b.toString(16).padStart(2, '0'); }).join('');
  }
  // Repli deterministe (FNV-1a double) pour environnements sans WebCrypto.
  let h1 = 0x811c9dc5; let h2 = 0x01000193;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ code, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ code, 0x811c9dc5) >>> 0;
  }
  return ('00000000' + h1.toString(16)).slice(-8) + ('00000000' + h2.toString(16)).slice(-8);
}

export async function hashDoc(doc) {
  if (!doc) return '';
  return sha256Hex(JSON.stringify({
    t: doc.title || '',
    m: doc.markdown || '',
    f: normalizeFolderPath(doc.folder || ''),
    d: doc.deletedAt != null ? 1 : 0,
    p: doc.pinned ? 1 : 0
  }));
}

export async function hashDataItem(item) {
  if (!item) return '';
  return sha256Hex(JSON.stringify({
    n: item.name || '',
    f: normalizeFolderPath(item.folder || ''),
    m: item.mime || '',
    s: item.size || 0,
    d: item.data || ''
  }));
}

export async function hashWorkspace(workspace) {
  const ws = normalizeWorkspace(workspace);
  const out = { docs: {}, images: {}, files: {}, customFolders: ws.customFolders.slice(), mediaFolders: ws.mediaFolders.slice() };
  for (const doc of ws.docs) out.docs[doc.id] = await hashDoc(doc);
  for (const image of ws.images) out.images[image.id] = await hashDataItem(image);
  for (const file of ws.files) out.files[file.id] = await hashDataItem(file);
  return out;
}

function defaultConflictId(prefix) {
  return prefix + '_conflict_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
}

function uniqueFolders(paths) {
  const seen = {};
  const out = [];
  (paths || []).forEach(function (raw) {
    const path = normalizeFolderPath(raw);
    if (!path || seen[path]) return;
    seen[path] = true;
    out.push(path);
  });
  return out.sort(function (a, b) { return a.localeCompare(b, 'fr'); });
}

function collectParentFolders(path) {
  const clean = normalizeFolderPath(path);
  if (!clean) return [];
  const parts = clean.split('/');
  const out = [];
  let cur = '';
  parts.forEach(function (part) {
    cur = cur ? cur + '/' + part : part;
    out.push(cur);
  });
  return out.slice(0, -1);
}

function mergeFolderSet(local, remote, base) {
  if (!Array.isArray(base)) return uniqueFolders(local.concat(remote));
  const baseMap = {};
  uniqueFolders(base).forEach(function (path) { baseMap[path] = true; });
  const keep = function (path, other) { return other.indexOf(path) !== -1 || !baseMap[path]; };
  return uniqueFolders(local.filter(function (p) { return keep(p, remote); }).concat(remote.filter(function (p) { return keep(p, local); })));
}

async function mergeDocs(localDocs, remoteDocs, baseDocs, options) {
  const now = options.now != null ? options.now : Date.now();
  const stamp = new Date(now).toISOString().slice(0, 16).replace('T', ' ');
  const makeId = options.makeId || function (prefix) { return defaultConflictId(prefix); };
  const localMap = {};
  const remoteMap = {};
  localDocs.forEach(function (doc) { localMap[doc.id] = doc; });
  remoteDocs.forEach(function (doc) { remoteMap[doc.id] = doc; });
  const base = baseDocs || {};
  const ids = {};
  Object.keys(localMap).forEach(function (id) { ids[id] = true; });
  Object.keys(remoteMap).forEach(function (id) { ids[id] = true; });
  Object.keys(base).forEach(function (id) { ids[id] = true; });
  const merged = [];
  const conflicts = [];
  const stats = { docsLocal: 0, docsRemote: 0, docsConflicts: 0 };

  for (const id of Object.keys(ids)) {
    const L = localMap[id] || null;
    const R = remoteMap[id] || null;
    const B = base[id] || null;
    const lHash = L ? await hashDoc(L) : '';
    const rHash = R ? await hashDoc(R) : '';
    const bHash = B ? (typeof B === 'string' ? B : (B.hash || '')) : '';
    let chosen = null;

    if (L && R) {
      if (lHash === rHash) {
        chosen = (Number(R.updatedAt) || 0) > (Number(L.updatedAt) || 0) ? R : L;
      } else if (B) {
        const lChanged = lHash !== bHash;
        const rChanged = rHash !== bHash;
        if (lChanged && !rChanged) chosen = L;
        else if (!lChanged && rChanged) chosen = R;
        else if (!lChanged && !rChanged) chosen = L;
        else {
          // Conflit : les deux cotes ont change differemment.
          const lActive = L.deletedAt == null;
          const rActive = R.deletedAt == null;
          stats.docsConflicts += 1;
          if (lActive && rActive) {
            conflicts.push({
              kind: 'doc', id: id, title: L.title || 'Sans titre', action: 'history',
              historyLabel: 'Version locale (conflit de synchronisation)',
              historyTitle: L.title || 'Sans titre',
              historyMarkdown: L.markdown || ''
            });
            chosen = R;
          } else if (lActive && !rActive) {
            chosen = L;
            conflicts.push({ kind: 'doc', id: id, title: L.title || 'Sans titre', action: 'keep-local' });
          } else if (!lActive && rActive) {
            chosen = R;
            conflicts.push({ kind: 'doc', id: id, title: R.title || 'Sans titre', action: 'keep-remote' });
          } else {
            chosen = L;
            conflicts.push({ kind: 'doc', id: id, title: L.title || 'Sans titre', action: 'keep-local' });
          }
        }
      } else {
        // Premier sync sans base : on garde le plus recent et on preserve l'autre.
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
    } else if (L) {
      if (!B) chosen = L;
      else if (lHash !== bHash) {
        chosen = L;
        stats.docsConflicts += 1;
        conflicts.push({ kind: 'doc', id: id, title: L.title || 'Sans titre', action: 'keep-local' });
      } else {
        // suppression distante appliquee
        chosen = null;
      }
    } else if (R) {
      if (!B) chosen = R;
      else if (rHash !== bHash) {
        chosen = R;
        stats.docsConflicts += 1;
        conflicts.push({ kind: 'doc', id: id, title: R.title || 'Sans titre', action: 'keep-remote' });
      } else {
        chosen = null;
      }
    }

    if (chosen) {
      merged.push(chosen);
      if (!L) stats.docsRemote += 1;
      else if (!R) stats.docsLocal += 1;
    }
  }
  return { docs: merged, conflicts: conflicts, stats: stats };
}

async function mergeDataItems(localItems, remoteItems, baseMap, options, kind) {
  const localMap = {};
  const remoteMap = {};
  localItems.forEach(function (item) { localMap[item.id] = item; });
  remoteItems.forEach(function (item) { remoteMap[item.id] = item; });
  const base = baseMap || {};
  const ids = {};
  Object.keys(localMap).forEach(function (id) { ids[id] = true; });
  Object.keys(remoteMap).forEach(function (id) { ids[id] = true; });
  Object.keys(base).forEach(function (id) { ids[id] = true; });
  const merged = [];
  const conflicts = [];
  const stats = { conflicts: 0 };

  for (const id of Object.keys(ids)) {
    const L = localMap[id] || null;
    const R = remoteMap[id] || null;
    const B = base[id] || null;
    const lHash = L ? await hashDataItem(L) : '';
    const rHash = R ? await hashDataItem(R) : '';
    const bHash = B ? (typeof B === 'string' ? B : (B.hash || '')) : '';
    let chosen = null;

    if (L && R) {
      if (lHash === rHash) chosen = L;
      else if (B) {
        const lChanged = lHash !== bHash;
        const rChanged = rHash !== bHash;
        if (lChanged && !rChanged) chosen = L;
        else if (!lChanged && rChanged) chosen = R;
        else if (!lChanged && !rChanged) chosen = L;
        else {
          chosen = L;
          stats.conflicts += 1;
          conflicts.push({ kind: kind, id: id, name: L.name || R.name || '', action: 'keep-local' });
        }
      } else {
        chosen = R;
        stats.conflicts += 1;
        conflicts.push({ kind: kind, id: id, name: R.name || L.name || '', action: 'keep-remote' });
      }
    } else if (L) {
      if (!B) chosen = L;
      else if (lHash !== bHash) {
        chosen = L;
        stats.conflicts += 1;
        conflicts.push({ kind: kind, id: id, name: L.name || '', action: 'keep-local' });
      } else chosen = null;
    } else if (R) {
      if (!B) chosen = R;
      else if (rHash !== bHash) {
        chosen = R;
        stats.conflicts += 1;
        conflicts.push({ kind: kind, id: id, name: R.name || '', action: 'keep-remote' });
      } else chosen = null;
    }
    if (chosen) merged.push(chosen);
  }
  return { items: merged, conflicts: conflicts, stats: stats };
}

export async function mergeWorkspaces(localInput, remoteInput, baseline, options) {
  const opts = options || {};
  const local = normalizeWorkspace(localInput);
  const remote = normalizeWorkspace(remoteInput);
  const base = baseline && typeof baseline === 'object' ? baseline : { docs: {}, images: {}, files: {} };

  const docsResult = await mergeDocs(local.docs, remote.docs, base.docs || {}, opts);
  const imagesResult = await mergeDataItems(local.images, remote.images, base.images || {}, opts, 'image');
  const filesResult = await mergeDataItems(local.files, remote.files, base.files || {}, opts, 'file');

  const mediaFolders = uniqueFolders(mergeFolderSet(local.mediaFolders || [], remote.mediaFolders || [], base.mediaFolders).concat(
    imagesResult.items.map(function (item) { return item.folder; }),
    filesResult.items.map(function (item) { return item.folder; })
  ).concat(
    imagesResult.items.reduce(function (acc, item) { return acc.concat(collectParentFolders(item.folder)); }, []),
    filesResult.items.reduce(function (acc, item) { return acc.concat(collectParentFolders(item.folder)); }, [])
  ));
  const customFolders = uniqueFolders(mergeFolderSet(local.customFolders || [], remote.customFolders || [], base.customFolders).concat(
    docsResult.docs.map(function (doc) { return doc.folder; }),
    docsResult.docs.reduce(function (acc, doc) { return acc.concat(collectParentFolders(doc.folder)); }, [])
  ));

  const merged = normalizeWorkspace({
    docs: docsResult.docs,
    images: imagesResult.items,
    files: filesResult.items,
    customFolders: customFolders,
    mediaFolders: mediaFolders
  });
  const conflicts = docsResult.conflicts.concat(imagesResult.conflicts, filesResult.conflicts);
  const stats = Object.assign({}, docsResult.stats, {
    imagesConflicts: imagesResult.stats.conflicts,
    filesConflicts: filesResult.stats.conflicts,
    conflicts: conflicts.length
  });
  return { merged: merged, conflicts: conflicts, stats: stats };
}

// ------------------------------------------------------------
// Client HTTP (contrat serveur MD8 Cloud)
//   GET  {base}/health.php
//   POST {base}/auth.php?action=login   {email,password} -> {token,user}
//   POST {base}/sync.php?action=pull    {deviceId} -> {revision,data}
//   POST {base}/sync.php?action=push    {deviceId,baseRevision,data} -> {revision}
//        (409 si baseRevision n'est plus la revision courante)
// ------------------------------------------------------------

export function cloudError(code, message, extra) {
  const err = new Error(message || code);
  err.code = code;
  if (extra) Object.assign(err, extra);
  return err;
}

async function readJsonResponse(response) {
  let payload = null;
  try {
    const text = await response.text();
    payload = text ? JSON.parse(text) : {};
  } catch (e) { payload = null; }
  return payload;
}

export function createCloudClient(config, fetchImpl) {
  const cfg = config || {};
  const base = normalizeServerUrl(cfg.url);
  const doFetch = fetchImpl || (typeof fetch === 'function' ? fetch.bind(globalThis) : null);
  if (!base) throw cloudError('CLOUD_NO_URL', 'Adresse du serveur manquante.');
  if (!doFetch) throw cloudError('CLOUD_NO_FETCH', 'Réseau indisponible dans cet environnement.');

  function headers(extra) {
    const h = Object.assign({ Accept: 'application/json' }, extra || {});
    if (cfg.token) h.Authorization = 'Bearer ' + cfg.token;
    return h;
  }

  async function requestJson(url, options) {
    let response;
    try {
      response = await doFetch(url, options);
    } catch (error) {
      throw cloudError('CLOUD_NETWORK', 'Serveur injoignable : ' + (error && error.message ? error.message : 'erreur réseau'));
    }
    return response;
  }

  const client = {
    baseUrl: base,

    async health() {
      const response = await requestJson(base + '/health.php', { method: 'GET', headers: headers(), cache: 'no-store' });
      const payload = await readJsonResponse(response);
      if (!response.ok) throw cloudError('CLOUD_HEALTH', 'Serveur indisponible (HTTP ' + response.status + ').', { status: response.status });
      return payload || { ok: true };
    },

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

    async login(email, password) {
      const response = await requestJson(base + '/auth.php?action=login', {
        method: 'POST',
        headers: headers({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ email: email || '', password: password || '' })
      });
      const payload = await readJsonResponse(response);
      if (!response.ok || !payload || !payload.token) {
        const message = (payload && (payload.error || payload.message)) || ('Connexion refusée (HTTP ' + response.status + ').');
        throw cloudError('CLOUD_AUTH', message, { status: response.status, payload: payload });
      }
      return payload;
    },

    async requestLoginLink(email, name) {
      const response = await requestJson(base + '/auth.php?action=request', {
        method: 'POST',
        headers: headers({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ email: email || '', name: name || '' })
      });
      const payload = await readJsonResponse(response);
      if (!response.ok || !payload || payload.ok === false) {
        const message = (payload && (payload.error || payload.message)) || ('Demande impossible (HTTP ' + response.status + ').');
        throw cloudError('CLOUD_AUTH', message, { status: response.status, payload: payload });
      }
      return payload;
    },

    async exchangeLoginLink(value, deviceId, deviceLabel) {
      const response = await requestJson(base + '/auth.php?action=exchange', {
        method: 'POST',
        headers: headers({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(Object.assign({ deviceId: deviceId || '', deviceLabel: deviceLabel || '' }, loginField(value)))
      });
      const payload = await readJsonResponse(response);
      if (!response.ok || !payload || payload.ok === false || !payload.token) {
        const message = (payload && (payload.error || payload.message)) || ('Lien invalide ou expiré (HTTP ' + response.status + ').');
        throw cloudError('CLOUD_AUTH', message, { status: response.status, payload: payload });
      }
      return payload;
    },

    async devRequest(action, extra) {
      const response = await requestJson(base + '/devices.php', {
        method: 'POST',
        headers: headers({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(Object.assign({ action: action || 'list' }, extra || {}))
      });
      const payload = await readJsonResponse(response);
      if (!response.ok || !payload || payload.ok === false) {
        const message = (payload && (payload.error || payload.message)) || ('Appareils indisponibles (HTTP ' + response.status + ').');
        throw cloudError('CLOUD_DEVICES', message, { status: response.status, payload: payload });
      }
      return payload;
    },

    async listDevices() {
      return client.devRequest('list');
    },

    async revokeDevice(id) {
      return client.devRequest('revoke', { id: Number(id) });
    },

    async renewDevice(id) {
      return client.devRequest('renew', { id: Number(id) });
    },

    async logout() {
      return client.devRequest('logout');
    },

    async pull(deviceId) {
      const response = await requestJson(base + '/sync.php?action=pull', {
        method: 'POST',
        headers: headers({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ deviceId: deviceId || '' })
      });
      const payload = await readJsonResponse(response);
      if (!response.ok) {
        const message = (payload && (payload.error || payload.message)) || ('Synchronisation indisponible (HTTP ' + response.status + ').');
        throw cloudError('CLOUD_PULL', message, { status: response.status, payload: payload });
      }
      return { revision: Number(payload && payload.revision) || 0, data: normalizeWorkspace(payload && payload.data) };
    },

    async push(deviceId, baseRevision, data) {
      const response = await requestJson(base + '/sync.php?action=push', {
        method: 'POST',
        headers: headers({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ deviceId: deviceId || '', baseRevision: Number(baseRevision) || 0, data: normalizeWorkspace(data) })
      });
      const payload = await readJsonResponse(response);
      if (response.status === 409) {
        throw cloudError('CLOUD_CONFLICT', 'Le serveur a avancé pendant la synchronisation.', {
          status: 409,
          revision: Number(payload && payload.revision) || 0,
          data: normalizeWorkspace(payload && payload.data)
        });
      }
      if (!response.ok) {
        const message = (payload && (payload.error || payload.message)) || ('Envoi impossible (HTTP ' + response.status + ').');
        throw cloudError('CLOUD_PUSH', message, { status: response.status, payload: payload });
      }
      return { revision: Number(payload && payload.revision) || (Number(baseRevision) + 1) };
    },

    async syncOnce(localWorkspace, baseline, options) {
      const opts = options || {};
      const deviceId = cfg.deviceId || '';
      const maxAttempts = Math.max(1, opts.maxAttempts || 3);
      let workingLocal = normalizeWorkspace(localWorkspace);
      let previousRemote = null;
      let allConflicts = [];
      let totalStats = { conflicts: 0, docsConflicts: 0, imagesConflicts: 0, filesConflicts: 0 };

      for (let attempt = 0; attempt < maxAttempts; attempt++) {
        const pulled = await client.pull(deviceId);
        const remote = pulled.data || emptyWorkspace();
        const mergeBaseline = attempt === 0 ? (baseline || { docs: {}, images: {}, files: {} }) : await hashWorkspace(previousRemote || emptyWorkspace());
        const result = await mergeWorkspaces(workingLocal, remote, mergeBaseline, opts);
        allConflicts = allConflicts.concat(result.conflicts || []);
        totalStats.conflicts += (result.stats && result.stats.conflicts) || 0;
        totalStats.docsConflicts += (result.stats && result.stats.docsConflicts) || 0;
        totalStats.imagesConflicts += (result.stats && result.stats.imagesConflicts) || 0;
        totalStats.filesConflicts += (result.stats && result.stats.filesConflicts) || 0;
        try {
          const pushed = await client.push(deviceId, pulled.revision, result.merged);
          return {
            merged: result.merged,
            baseline: await hashWorkspace(result.merged),
            revision: pushed.revision,
            conflicts: allConflicts,
            attempts: attempt + 1,
            stats: totalStats
          };
        } catch (error) {
          if (error && error.code === 'CLOUD_CONFLICT' && attempt < maxAttempts - 1) {
            workingLocal = result.merged;
            previousRemote = remote;
            continue;
          }
          throw error;
        }
      }
      throw cloudError('CLOUD_SYNC', 'Impossible de synchroniser après plusieurs tentatives.');
    }
  };
  return client;
}
