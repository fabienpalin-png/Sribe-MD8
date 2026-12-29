# Plan 004 - Cloud ScribeMD UI: magic link and devices

Status: DONE

## Goal
Replace the password login in the Cloud ScribeMD card with the magic-link flow, add a logged-in device list with revoke/renew actions, update the beta URL and add Node UI checks.

## Context
- Frontend: `src/index.html`, `src/js/app.js`, `src/app.css`. Client helpers already exist in `src/js/cloud-auth.js` and `src/js/cloud.js`.
- `tests/cloud-ui.test.mjs` is new and runs static checks plus `node --check src/js/app.js`.
- Keep all other app features intact. Existing `cloudSyncNow` and `setupCloudAutoSync` remain.

## Files allowed
- create: `tests/cloud-ui.test.mjs`
- modify: `src/js/app.js`
- modify: `src/index.html`
- modify: `src/app.css`

## Out of scope
- Tauri deep-link protocol (`scribemd8://`), web alert banner, server files.

## Steps

### [x] Step 1 - Add UI test runner and cloud constants

- File: `tests/cloud-ui.test.mjs` (create) and `src/js/app.js` (modify)
- Change: In `src/js/app.js`, insert this import after the `cloud.js` import:
```js
import { deviceLabelFromUserAgent, formatDeviceDate } from './cloud-auth.js';
```
Replace the `cloudConfig: { ... },` line in `const state = {` and the following cloud fields with:
```js
  cloudConfig: { url: '', email: '', token: '', deviceId: '', autoSync: false, lastSyncAt: 0, revision: 0, lastError: '', serverMode: 'personal', pendingRequest: false, pendingAt: 0 },
  cloudSyncing: false,
  cloudSyncTimer: null,
  cloudStatusOverride: null,
  cloudDevices: [],
  cloudDevicesLoaded: false,
  cloudDevicesLoading: false,
  cloudDevicesError: '',
```
Replace the config default line inside `loadCloudConfig()` with:
```js
  const cfg = { url: '', email: '', token: '', deviceId: '', autoSync: false, lastSyncAt: 0, revision: 0, lastError: '', serverMode: 'personal', pendingRequest: false, pendingAt: 0 };
```
Replace `const OVH_BETA_SERVER_URL = 'https://arts-vivants.fr/jeux/MD8-Cloud';` with:
```js
const OVH_BETA_SERVER_URL = 'https://arts-vivants.fr/MD8-Cloud';
```
Then create `tests/cloud-ui.test.mjs` with:
```js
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
  constants: () => {
    check('auth helpers import', app.includes("import { deviceLabelFromUserAgent, formatDeviceDate } from './cloud-auth.js';"));
    check('beta url updated', app.includes("const OVH_BETA_SERVER_URL = 'https://arts-vivants.fr/MD8-Cloud';"));
    check('cloud state fields', app.includes('cloudDevices: []') && app.includes('cloudDevicesError:'));
    check('pending config default', app.includes('pendingRequest: false'));
  },
  render: () => {
    check('render request button', app.includes("const requestBtn = $('cloud-request-link-btn');"));
    check('render login field', app.includes("const loginField = $('cloud-login-field');"));
    check('render pending message', app.includes('Demande en cours de validation par l'));
    check('render devices call', app.includes('renderCloudDevices();'));
  },
  devices: () => {
    check('render devices function', app.includes('function renderCloudDevices()'));
    check('refresh devices function', app.includes('async function cloudRefreshDevices()'));
    check('list devices call', app.includes('client.listDevices()'));
    check('device actions labels', app.includes('Renouveler le lien') && app.includes('Révoquer'));
  },
  deviceAction: () => {
    check('device action function', app.includes('async function cloudDeviceAction('));
    check('device action uses api', app.includes('client.renewDevice(') && app.includes('client.revokeDevice('));
    check('device action confirm dialog', app.includes('confirmDialog('));
  },
  auth: () => {
    check('request link function', app.includes('async function requestCloudLink()'));
    check('connect uses exchange', app.includes('client.exchangeLoginLink(') && app.includes('deviceLabelFromUserAgent('));
    check('old password removed', !app.includes('cloud-password') && !app.includes('requestCloudAccess'));
    check('pending status cleared', app.includes('pendingRequest = false'));
  },
  events: () => {
    check('request link listener', app.includes("$('cloud-request-link-btn')"));
    check('login link listener', app.includes("$('cloud-login-link')"));
    check('device action listener', app.includes('data-cloud-device-action'));
    check('initial devices refresh', app.includes('cloudRefreshDevices();'));
  },
  html: () => {
    check('request button in html', html.includes('id="cloud-request-link-btn"'));
    check('login link input in html', html.includes('id="cloud-login-link"'));
    check('devices list in html', html.includes('id="cloud-device-list"') && html.includes('id="cloud-devices-block"'));
    check('password input removed', !html.includes('cloud-password'));
    check('device styles', css.includes('.cloud-device-item'));
  }
};

const order = ['constants', 'render', 'devices', 'deviceAction', 'auth', 'events', 'html'];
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
  console.log('cloud-ui: ' + failures + ' FAILURE(S)');
  process.exit(1);
}
console.log('cloud-ui: OK');
```
- VERIFY: `node tests/cloud-ui.test.mjs constants` -> expected: `cloud-ui: OK`

### [x] Step 2 - Replace renderCloudPanel

- File: `src/js/app.js` (modify)
- Change: Replace the entire existing `function renderCloudPanel() { ... }` (the function starting at `function renderCloudPanel() {` and ending before `async function buildLocalWorkspace()`) with:
```js
function renderCloudPanel() {
  const cfg = state.cloudConfig || {};
  const serverModeSel = $('cloud-server-mode');
  if (serverModeSel) serverModeSel.value = cfg.serverMode === 'beta' ? 'beta' : 'personal';
  const urlInput = $('cloud-url');
  if (urlInput && document.activeElement !== urlInput) urlInput.value = cfg.url || '';
  const emailInput = $('cloud-email');
  if (emailInput && document.activeElement !== emailInput) emailInput.value = cfg.email || '';
  const auto = $('cloud-auto-sync');
  if (auto) auto.checked = Boolean(cfg.autoSync);
  const syncBtn = $('cloud-sync-btn');
  if (syncBtn) syncBtn.disabled = !cfg.token || state.cloudSyncing;
  const discBtn = $('cloud-disconnect-btn');
  if (discBtn) discBtn.disabled = !cfg.token;
  const connectBtn = $('cloud-connect-btn');
  if (connectBtn) connectBtn.disabled = Boolean(state.cloudSyncing);
  const requestBtn = $('cloud-request-link-btn');
  if (requestBtn) requestBtn.classList.toggle('hidden', Boolean(cfg.token) || Boolean(cfg.pendingRequest));
  const loginField = $('cloud-login-field');
  if (loginField) loginField.classList.toggle('hidden', Boolean(cfg.token));
  const loginInput = $('cloud-login-link');
  if (loginInput && cfg.token) loginInput.value = '';
  const status = $('cloud-status');
  if (status) {
    if (state.cloudStatusOverride) {
      status.textContent = state.cloudStatusOverride.text;
      status.className = 'tool-status' + (state.cloudStatusOverride.kind ? ' is-' + state.cloudStatusOverride.kind : '');
    } else if (state.cloudSyncing) {
      status.textContent = 'Synchronisation en cours…';
      status.className = 'tool-status is-busy';
    } else if (cfg.lastError) {
      status.textContent = 'Dernière erreur : ' + cfg.lastError;
      status.className = 'tool-status is-error';
    } else if (cfg.token) {
      status.textContent = 'Connecté : ' + (cfg.email || 'compte') +
        (cfg.lastSyncAt ? ' — dernière synchronisation : ' + new Date(cfg.lastSyncAt).toLocaleString('fr-FR') : ' — jamais synchronisé');
      status.className = 'tool-status is-ok';
    } else if (cfg.pendingRequest) {
      status.textContent = 'Demande en cours de validation par l’administrateur.';
      status.className = 'tool-status';
    } else {
      status.textContent = 'Local — aucune connexion requise.';
      status.className = 'tool-status';
    }
  }
  const info = $('cloud-sync-info');
  if (info) {
    const parts = [];
    if (cfg.revision) parts.push('Révision serveur : ' + cfg.revision);
    if (cfg.deviceId) parts.push('Appareil : ' + cfg.deviceId);
    info.textContent = parts.join(' · ');
  }
  renderCloudDevices();
}
```
- VERIFY: `node tests/cloud-ui.test.mjs render` -> expected: `cloud-ui: OK`

### [x] Step 3 - Add device list rendering and refresh

- File: `src/js/app.js` (modify)
- Change: Insert these two functions immediately before `async function buildLocalWorkspace()`:
```js
function renderCloudDevices() {
  const cfg = state.cloudConfig || {};
  const block = $('cloud-devices-block');
  const list = $('cloud-device-list');
  if (!block || !list) return;
  const connected = Boolean(cfg.token);
  block.classList.toggle('hidden', !connected);
  if (!connected) {
    list.innerHTML = '';
    return;
  }
  if (state.cloudDevicesLoading) {
    list.innerHTML = '<li class="cloud-device-empty">Chargement des appareils…</li>';
    return;
  }
  if (state.cloudDevicesError) {
    list.innerHTML = '<li class="cloud-device-empty">' + escapeHtml(state.cloudDevicesError) + '</li>';
    return;
  }
  const devices = state.cloudDevices || [];
  if (!devices.length) {
    list.innerHTML = '<li class="cloud-device-empty">Aucun appareil connecté.</li>';
    return;
  }
  list.innerHTML = devices.map(function (device) {
    const label = device.label || ('Appareil ' + (device.device_id || ''));
    const current = device.current ? ' <span class="cloud-device-current">cet appareil</span>' : '';
    const lastSeen = formatDeviceDate(device.last_seen);
    return '<li class="cloud-device-item">' +
      '<div class="cloud-device-main"><strong>' + escapeHtml(label) + current + '</strong>' +
      '<span class="cloud-device-meta">' + escapeHtml(lastSeen ? 'Dernière activité : ' + lastSeen : '') + '</span></div>' +
      '<div class="cloud-device-actions">' +
      '<button type="button" class="btn btn-ghost" data-cloud-device-action="revoke" data-device-id="' + escapeHtml(String(device.id)) + '">Révoquer</button>' +
      '<button type="button" class="btn btn-ghost" data-cloud-device-action="renew" data-device-id="' + escapeHtml(String(device.id)) + '">Renouveler le lien</button>' +
      '</div></li>';
  }).join('');
}

async function cloudRefreshDevices() {
  const cfg = state.cloudConfig || {};
  if (!cfg.token) {
    state.cloudDevices = [];
    state.cloudDevicesLoaded = false;
    state.cloudDevicesLoading = false;
    state.cloudDevicesError = '';
    renderCloudDevices();
    return;
  }
  if (state.cloudDevicesLoading) return;
  state.cloudDevicesLoading = true;
  state.cloudDevicesError = '';
  renderCloudDevices();
  try {
    const client = createCloudClient(cfg);
    const result = await client.listDevices();
    state.cloudDevices = Array.isArray(result.devices) ? result.devices : [];
    state.cloudDevicesLoaded = true;
  } catch (error) {
    state.cloudDevicesError = 'Appareils indisponibles : ' + String(error && error.message ? error.message : error);
    state.cloudDevices = [];
    state.cloudDevicesLoaded = true;
  } finally {
    state.cloudDevicesLoading = false;
    renderCloudDevices();
  }
}
```
- VERIFY: `node tests/cloud-ui.test.mjs devices` -> expected: `cloud-ui: OK`

### [x] Step 4 - Add device revoke and renew action

- File: `src/js/app.js` (modify)
- Change: Insert this function immediately after the `cloudRefreshDevices` function (before `async function buildLocalWorkspace()`):
```js
async function cloudDeviceAction(id, action) {
  const cfg = state.cloudConfig || {};
  if (!cfg.token || !id) return;
  const device = (state.cloudDevices || []).find(function (d) { return Number(d.id) === Number(id); });
  if (!device) return;
  const isCurrent = Boolean(device.current);
  const renew = action === 'renew';
  const ok = await confirmDialog(
    renew ? 'Renouveler le lien de connexion' : 'Révoquer l’appareil',
    renew
      ? 'Révoquer cet appareil et renvoyer un nouveau lien de connexion à ' + (cfg.email || 'votre adresse e-mail') + ' ?'
      : 'Révoquer cet appareil ? Vous devrez vous reconnecter avec un nouveau lien.',
    renew ? 'Renouveler' : 'Révoquer',
    true
  );
  if (!ok) return;
  cloudSetStatus('Mise à jour de l’appareil…', 'busy');
  try {
    const client = createCloudClient(cfg);
    const result = renew ? await client.renewDevice(id) : await client.revokeDevice(id);
    if (renew) {
      const msg = (result && result.message) || 'Appareil révoqué. Nouveau lien envoyé par e-mail.';
      const kind = result && result.mail_sent === false ? 'warn' : 'ok';
      if (isCurrent) {
        await cloudDisconnect();
        cloudSetStatus(msg, kind);
        return;
      }
      cloudSetStatus(msg, kind);
      await cloudRefreshDevices();
      renderCloudPanel();
    } else {
      if (isCurrent) {
        await cloudDisconnect();
        cloudSetStatus('Appareil révoqué — reconnexion nécessaire.', 'ok');
        return;
      }
      cloudSetStatus('Appareil révoqué.', 'ok');
      await cloudRefreshDevices();
      renderCloudPanel();
    }
  } catch (error) {
    cloudSetStatus('Action impossible : ' + String(error && error.message ? error.message : error), 'error');
  }
}
```
- VERIFY: `node tests/cloud-ui.test.mjs deviceAction` -> expected: `cloud-ui: OK`

### [x] Step 5 - Replace cloud connect, disconnect and request functions

- File: `src/js/app.js` (modify)
- Change: Replace the entire `async function cloudConnect()` function with:
```js
async function cloudConnect() {
  if (state.cloudSyncing) return;
  const cfg = state.cloudConfig;
  const urlInput = $('cloud-url');
  const emailInput = $('cloud-email');
  const linkInput = $('cloud-login-link');
  const url = normalizeServerUrl(urlInput ? urlInput.value : '') || (cfg.serverMode === 'beta' ? OVH_BETA_SERVER_URL : '');
  const email = String(emailInput ? emailInput.value : (cfg.email || '')).trim();
  const value = String(linkInput ? linkInput.value : '').trim();
  if (!url) {
    cloudSetStatus('Adresse du serveur requise.', 'error');
    renderCloudPanel();
    return;
  }
  if (!value) {
    cloudSetStatus('Collez le lien de connexion ou le code reçu par e-mail.', 'error');
    renderCloudPanel();
    return;
  }
  cfg.url = url;
  cfg.email = email || cfg.email || '';
  await persistCloudConfig();
  cloudSetStatus('Connexion au serveur…', 'busy');
  renderCloudPanel();
  try {
    const client = createCloudClient({ url: url });
    await client.health();
    const result = await client.exchangeLoginLink(value, cfg.deviceId, deviceLabelFromUserAgent(navigator.userAgent || '', isTauriApp()));
    cfg.token = result.token;
    cfg.email = (result.user && result.user.email) || cfg.email || email || '';
    cfg.pendingRequest = false;
    cfg.pendingAt = 0;
    cfg.lastError = '';
    state.cloudDevices = [];
    state.cloudDevicesLoaded = false;
    state.cloudDevicesError = '';
    await persistCloudConfig();
    if (linkInput) linkInput.value = '';
    cloudSetStatus('Connecté : ' + cfg.email + '. Cliquez sur Synchroniser pour lancer la synchronisation.', 'ok');
    renderCloudPanel();
    setupCloudAutoSync();
    cloudRefreshDevices();
    if (cfg.autoSync) cloudSyncNow({ silent: false });
  } catch (error) {
    cfg.lastError = String(error && error.message ? error.message : error);
    await persistCloudConfig();
    cloudSetStatus('Connexion impossible : ' + cfg.lastError, 'error');
    renderCloudPanel();
  }
}
```
Replace the entire `async function cloudDisconnect()` function with:
```js
async function cloudDisconnect() {
  const cfg = state.cloudConfig;
  cfg.token = '';
  cfg.lastError = '';
  cfg.pendingRequest = false;
  cfg.pendingAt = 0;
  await persistCloudConfig();
  stopCloudAutoSync();
  state.cloudStatusOverride = null;
  state.cloudDevices = [];
  state.cloudDevicesLoaded = false;
  state.cloudDevicesLoading = false;
  state.cloudDevicesError = '';
  renderCloudPanel();
  cloudSetStatus('Déconnecté — mode local.', '');
  renderCloudPanel();
}
```
Replace the entire `setCloudAccessStatus` and `requestCloudAccess` functions with:
```js
async function requestCloudLink() {
  const cfg = state.cloudConfig;
  const urlInput = $('cloud-url');
  const emailInput = $('cloud-email');
  const url = normalizeServerUrl(urlInput ? urlInput.value : '') || (cfg.serverMode === 'beta' ? OVH_BETA_SERVER_URL : '');
  const email = String(emailInput ? emailInput.value : (cfg.email || '')).trim();
  if (!url) {
    cloudSetStatus('Adresse du serveur requise.', 'error');
    renderCloudPanel();
    return;
  }
  if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    cloudSetStatus('Indiquez une adresse e-mail valide pour demander le lien de connexion.', 'error');
    renderCloudPanel();
    return;
  }
  cfg.url = url;
  cfg.email = email;
  cfg.pendingRequest = false;
  cfg.pendingAt = 0;
  await persistCloudConfig();
  cloudSetStatus('Demande de lien de connexion…', 'busy');
  renderCloudPanel();
  try {
    const client = createCloudClient({ url: url });
    const result = await client.requestLoginLink(email, '');
    cfg.pendingRequest = true;
    cfg.pendingAt = Date.now();
    cfg.lastError = '';
    await persistCloudConfig();
    cloudSetStatus((result && result.message) || 'Demande en cours de validation par l’administrateur.', 'ok');
    renderCloudPanel();
  } catch (error) {
    cfg.lastError = String(error && error.message ? error.message : error);
    await persistCloudConfig();
    cloudSetStatus('Demande impossible : ' + cfg.lastError, 'error');
    renderCloudPanel();
  }
}
```
- VERIFY: `node tests/cloud-ui.test.mjs auth` -> expected: `cloud-ui: OK`

### [x] Step 6 - Update cloud event bindings

- File: `src/js/app.js` (modify)
- Change: Replace the entire `function bindCloudEvents() { ... }` function with:
```js
function bindCloudEvents() {
  const updateCheckBtn = $('update-check-btn');
  if (updateCheckBtn) updateCheckBtn.addEventListener('click', checkForUpdates);
  const cloudServerMode = $('cloud-server-mode');
  if (cloudServerMode) cloudServerMode.addEventListener('change', changeCloudServerMode);
  const cloudInstallLink = $('cloud-install-link');
  if (cloudInstallLink) cloudInstallLink.addEventListener('click', showCloudInstallHelp);
  const requestLinkBtn = $('cloud-request-link-btn');
  if (requestLinkBtn) requestLinkBtn.addEventListener('click', requestCloudLink);
  const testBtn = $('cloud-test-btn');
  if (testBtn) testBtn.addEventListener('click', cloudTestServer);
  const connectBtn = $('cloud-connect-btn');
  if (connectBtn) connectBtn.addEventListener('click', cloudConnect);
  const syncBtn = $('cloud-sync-btn');
  if (syncBtn) syncBtn.addEventListener('click', function () { cloudSyncNow({ silent: false }); });
  const discBtn = $('cloud-disconnect-btn');
  if (discBtn) discBtn.addEventListener('click', cloudDisconnect);
  const auto = $('cloud-auto-sync');
  if (auto) {
    auto.addEventListener('change', async function () {
      state.cloudConfig.autoSync = Boolean(auto.checked);
      await persistCloudConfig();
      setupCloudAutoSync();
    });
  }
  const loginInput = $('cloud-login-link');
  if (loginInput) {
    loginInput.addEventListener('keydown', function (event) {
      if (event.key === 'Enter') { event.preventDefault(); cloudConnect(); }
    });
  }
  const deviceList = $('cloud-device-list');
  if (deviceList) {
    deviceList.addEventListener('click', function (event) {
      const btn = event.target && event.target.closest ? event.target.closest('[data-cloud-device-action]') : null;
      if (!btn) return;
      const id = Number(btn.getAttribute('data-device-id')) || 0;
      const action = btn.getAttribute('data-cloud-device-action');
      if (id && action) cloudDeviceAction(id, action);
    });
  }
  window.addEventListener('online', function () {
    const cfg = state.cloudConfig || {};
    if (cfg.autoSync && cfg.token && !state.cloudSyncing) cloudSyncNow({ silent: false });
  });
  if (state.cloudConfig && state.cloudConfig.token) cloudRefreshDevices();
}
```
- VERIFY: `node tests/cloud-ui.test.mjs events` -> expected: `cloud-ui: OK`

### [x] Step 7 - Update server card HTML and cloud CSS

- File: `src/index.html` (modify) and `src/app.css` (modify)
- Change: In `src/index.html`, replace the current `<section class="setting-card" id="server-card"> ... </section>` block with:
```html
            <section class="setting-card" id="server-card">
              <h2>Cloud ScribeMD</h2>
              <p class="tool-hint">Synchronisation cloud ScribeMD (API HTTPS + MySQL) : le document reste local-first ; les conflits sont résolus par fusion à trois points et copie locale.</p>
              <div class="cloud-install-line">
                <button class="btn btn-quiet" id="cloud-install-link" type="button">API d’installation sur serveur personnel</button>
              </div>
              <label class="field-label" for="cloud-server-mode">Serveur</label>
              <select id="cloud-server-mode" class="app-select">
                <option value="personal">Mon serveur personnel</option>
                <option value="beta">Serveur Bêta test (OVH)</option>
              </select>
              <label class="field-label" for="cloud-url">Adresse du serveur</label>
              <input class="modal-input" id="cloud-url" type="url" placeholder="https://exemple.fr/MD8" autocomplete="off" spellcheck="false">
              <label class="field-label" for="cloud-email">E-mail :</label>
              <input class="modal-input" id="cloud-email" type="email" placeholder="vous@exemple.fr" autocomplete="username">
              <div class="cloud-request-line">
                <button class="btn btn-accent" id="cloud-request-link-btn" type="button">Recevoir un lien de connexion</button>
              </div>
              <div class="cloud-login-field" id="cloud-login-field">
                <label class="field-label" for="cloud-login-link">Lien de connexion (ou code) :</label>
                <input class="modal-input" id="cloud-login-link" type="text" placeholder="Collez le lien reçu ou le code à 8 caractères" autocomplete="off" spellcheck="false">
              </div>
              <div class="card-actions cloud-actions">
                <button class="btn btn-accent" id="cloud-connect-btn" type="button">Se connecter</button>
                <button class="btn btn-ghost" id="cloud-test-btn" type="button">Tester le serveur</button>
                <button class="btn btn-ghost" id="cloud-sync-btn" type="button">Synchroniser</button>
                <button class="btn btn-quiet" id="cloud-disconnect-btn" type="button">Se déconnecter</button>
              </div>
              <label class="cloud-check"><input type="checkbox" id="cloud-auto-sync"> Synchronisation automatique (toutes les 60 s)</label>
              <p class="tool-status" id="cloud-status">Local — aucune connexion requise.</p>
              <p class="tool-hint" id="cloud-sync-info"></p>
              <div class="cloud-devices hidden" id="cloud-devices-block">
                <h3 class="cloud-devices-title">Appareils connectés</h3>
                <ul class="cloud-device-list" id="cloud-device-list"></ul>
              </div>
            </section>
```
In `src/app.css`, insert immediately after the existing `#cloud-status.is-busy` line:
```css
.cloud-request-line { margin: 7px 0 3px; }
.cloud-request-line .btn { width: 100%; }
.cloud-login-field { margin-top: 4px; }
.cloud-devices { margin-top: 10px; padding-top: 8px; border-top: 1px solid var(--line); }
.cloud-devices-title { margin: 0 0 6px; font-size: 11px; font-weight: 650; color: var(--muted); }
.cloud-device-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 5px; }
.cloud-device-item { display: flex; align-items: center; justify-content: space-between; gap: 6px; padding: 6px 7px; border: 1px solid var(--line); border-radius: 8px; background: var(--paper); }
.cloud-device-main { display: flex; flex-direction: column; gap: 1px; min-width: 0; font-size: 10px; }
.cloud-device-main strong { font-size: 10.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cloud-device-current { font-size: 9px; color: var(--accent); margin-left: 4px; }
.cloud-device-meta { font-size: 9px; color: var(--muted); }
.cloud-device-actions { display: flex; flex-direction: column; gap: 3px; flex: 0 0 auto; }
.cloud-device-actions .btn { height: 24px; padding: 0 6px; font-size: 9.5px; }
.cloud-device-empty { font-size: 10px; color: var(--muted); padding: 4px 0; }
```
- VERIFY: `node tests/cloud-ui.test.mjs html` -> expected: `cloud-ui: OK`

### [x] Step 8 - Run all cloud UI and existing checks

- File: `tests/cloud-ui.test.mjs` (modify, no change needed)
- Change: No source change. Run the full UI suite and existing tests.
- VERIFY: `node tests/cloud-ui.test.mjs` -> expected: `cloud-ui: OK`

## Definition of done
- [x] Cloud card shows e-mail, request-link button, login-link input and connected-device list.
- [x] Password input and old `requestCloudAccess` flow are removed from the card.
- [x] `cloudConnect()` exchanges the pasted link/code and stores the device token.
- [x] Devices can be listed, revoked and renewed from the card.
- [x] Beta URL is `https://arts-vivants.fr/MD8-Cloud`.
- [x] `node tests/cloud-ui.test.mjs` prints `cloud-ui: OK`.

## Blockers
(empty - the executor fills this section)
