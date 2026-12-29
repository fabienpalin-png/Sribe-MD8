# Plan 005 - Web alert banner and login modal

Status: DONE

## Goal
Show a web-only warning banner when the browser app is not connected, with JSON export, beta login and self-hosting links, and add a modal login dialog (e-mail, magic link, code).

## Context
- Frontend: `src/index.html`, `src/app.css`, `src/js/app.js`.
- The banner is shown only when `!isTauriApp() && !state.cloudConfig.token`; `isTauriApp()` already exists in app.js.
- The cloud client already has `requestLoginLink()` and `exchangeLoginLink()`.
- Existing helpers: `showModal`, `hideModal`, `exportAllData`, `showCloudInstallHelp`, `cloudSetStatus`, `renderCloudPanel`, `persistCloudConfig`, `setupCloudAutoSync`, `cloudRefreshDevices`.

## Files allowed
- create: `tests/cloud-web.test.mjs`
- modify: `src/index.html`
- modify: `src/app.css`
- modify: `src/js/app.js`

## Out of scope
- Tauri deep-link protocol and server files.

## Steps

### [x] Step 1 - Add banner markup, CSS and web test skeleton

- File: `src/index.html` (modify), `src/app.css` (modify), `tests/cloud-web.test.mjs` (create)
- Change: In `src/index.html`, immediately after `<div class="app-window" id="app-window">`, insert:
```html
    <div class="web-banner hidden" id="web-local-banner" role="alert">
      <span class="web-banner-text">⚠️ Vous n’êtes pas connecté(e). Vos données sont enregistrées dans ce navigateur et peuvent disparaître. Pensez à la sauvegarde : <strong>Stockage → Exporter toutes les données (JSON)</strong>. Vous pouvez vous connecter au serveur bêta-test, mais nous vous conseillons de vous héberger.</span>
      <span class="web-banner-actions">
        <button class="btn btn-ghost" id="web-banner-export-btn" type="button">Exporter les données (JSON)</button>
        <button class="btn btn-accent" id="web-banner-login-btn" type="button">Se connecter</button>
        <button class="btn btn-ghost" id="web-banner-install-btn" type="button">Installer l’API</button>
      </span>
    </div>
```
Append to the end of `src/app.css`:
```css
/* Bandeau web non connecte */
.web-banner {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  padding: 9px 16px;
  background: #fbf1d9;
  border-bottom: 1px solid #e4d29f;
  color: #5c4a22;
  font-size: 11.5px;
  line-height: 1.45;
}
html.dark .web-banner { background: #3a3020; border-color: #5b4a2c; color: #f0dfb8; }
.web-banner-text { flex: 1 1 420px; min-width: 0; }
.web-banner-actions { display: flex; align-items: center; gap: 6px; flex: 0 0 auto; }
.web-banner-actions .btn { height: 26px; padding: 0 8px; font-size: 10px; }
```
Create `tests/cloud-web.test.mjs` with:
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
```
- VERIFY: `node tests/cloud-web.test.mjs html` -> expected: `cloud-web: OK`

### [x] Step 2 - Add renderWebBanner and login modal functions

- File: `src/js/app.js` (modify)
- Change: Replace the end of `renderCloudPanel()`:
```js
  renderCloudDevices();
}
```
with:
```js
  renderCloudDevices();
  renderWebBanner();
}
```
Then insert these functions immediately before `async function buildLocalWorkspace()`:
```js
function renderWebBanner() {
  const banner = $('web-local-banner');
  if (!banner) return;
  const cfg = state.cloudConfig || {};
  const show = !isTauriApp() && !cfg.token;
  banner.classList.toggle('hidden', !show);
}

function openCloudLoginModal() {
  if (isTauriApp()) return;
  const cfg = state.cloudConfig || {};
  const serverUrl = OVH_BETA_SERVER_URL;
  const card = showModal(
    '<h2>Connexion au serveur bêta-test</h2>' +
    '<p class="tool-hint">Serveur : ' + escapeHtml(serverUrl) + '</p>' +
    '<label class="field-label" for="modal-cloud-email">E-mail :</label>' +
    '<input class="modal-input" id="modal-cloud-email" type="email" placeholder="vous@exemple.fr" autocomplete="username" value="' + escapeHtml(cfg.email || '') + '">' +
    '<button class="btn btn-accent" id="modal-cloud-request-btn" type="button">Recevoir un lien de connexion</button>' +
    '<label class="field-label" for="modal-cloud-link">Lien de connexion (ou code) :</label>' +
    '<input class="modal-input" id="modal-cloud-link" type="text" placeholder="Collez le lien reçu ou le code à 8 caractères" autocomplete="off" spellcheck="false">' +
    '<p class="tool-status" id="modal-cloud-status"></p>' +
    '<div class="modal-actions">' +
    '<button class="btn btn-ghost" id="modal-cloud-close-btn" type="button">Fermer</button>' +
    '<button class="btn btn-accent" id="modal-cloud-connect-btn" type="button">Se connecter</button>' +
    '</div>'
  );
  const emailInput = card.querySelector('#modal-cloud-email');
  const linkInput = card.querySelector('#modal-cloud-link');
  const statusEl = card.querySelector('#modal-cloud-status');
  function setModalStatus(text, kind) {
    if (!statusEl) return;
    statusEl.textContent = text || '';
    statusEl.className = 'tool-status' + (kind ? ' is-' + kind : '');
  }
  function emailValue() { return String(emailInput ? emailInput.value : '').trim(); }
  function linkValue() { return String(linkInput ? linkInput.value : '').trim(); }
  card.querySelector('#modal-cloud-close-btn').addEventListener('click', hideModal);
  card.querySelector('#modal-cloud-request-btn').addEventListener('click', async function () {
    const email = emailValue();
    if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
      setModalStatus('Indiquez une adresse e-mail valide.', 'error');
      return;
    }
    setModalStatus('Demande de lien de connexion…', 'busy');
    try {
      const client = createCloudClient({ url: serverUrl });
      const result = await client.requestLoginLink(email, '');
      cfg.email = email;
      cfg.url = serverUrl;
      cfg.serverMode = 'beta';
      cfg.pendingRequest = true;
      cfg.pendingAt = Date.now();
      cfg.lastError = '';
      await persistCloudConfig();
      setModalStatus((result && result.message) || 'Demande en cours de validation par l’administrateur.', 'ok');
      renderCloudPanel();
    } catch (error) {
      setModalStatus('Demande impossible : ' + String(error && error.message ? error.message : error), 'error');
    }
  });
  card.querySelector('#modal-cloud-connect-btn').addEventListener('click', async function () {
    const value = linkValue();
    if (!value) {
      setModalStatus('Collez le lien de connexion ou le code reçu par e-mail.', 'error');
      return;
    }
    setModalStatus('Connexion au serveur…', 'busy');
    try {
      const client = createCloudClient({ url: serverUrl });
      await client.health();
      const result = await client.exchangeLoginLink(value, cfg.deviceId, deviceLabelFromUserAgent(navigator.userAgent || '', isTauriApp()));
      if (!result || !result.token) throw new Error('Réponse invalide.');
      cfg.url = serverUrl;
      cfg.serverMode = 'beta';
      cfg.token = result.token;
      cfg.email = (result.user && result.user.email) || emailValue() || cfg.email || '';
      cfg.pendingRequest = false;
      cfg.pendingAt = 0;
      cfg.lastError = '';
      state.cloudDevices = [];
      state.cloudDevicesLoaded = false;
      state.cloudDevicesError = '';
      await persistCloudConfig();
      hideModal();
      cloudSetStatus('Connecté : ' + cfg.email + '. Cliquez sur Synchroniser pour lancer la synchronisation.', 'ok');
      renderCloudPanel();
      setupCloudAutoSync();
      cloudRefreshDevices();
      if (cfg.autoSync) cloudSyncNow({ silent: false });
    } catch (error) {
      setModalStatus('Connexion impossible : ' + String(error && error.message ? error.message : error), 'error');
    }
  });
  if (emailInput) emailInput.focus();
}
```
- VERIFY: `node tests/cloud-web.test.mjs js` -> expected: `cloud-web: OK`

### [x] Step 3 - Wire web banner events

- File: `src/js/app.js` (modify)
- Change: At the end of `bindCloudEvents()`, replace:
```js
  if (state.cloudConfig && state.cloudConfig.token) cloudRefreshDevices();
}
```
with:
```js
  if (state.cloudConfig && state.cloudConfig.token) cloudRefreshDevices();
  const bannerLogin = $('web-banner-login-btn');
  if (bannerLogin) bannerLogin.addEventListener('click', openCloudLoginModal);
  const bannerInstall = $('web-banner-install-btn');
  if (bannerInstall) bannerInstall.addEventListener('click', showCloudInstallHelp);
  const bannerExport = $('web-banner-export-btn');
  if (bannerExport) bannerExport.addEventListener('click', exportAllData);
}
```
- VERIFY: `node tests/cloud-web.test.mjs events` -> expected: `cloud-web: OK`

### [x] Step 4 - Run all web and existing checks

- File: `tests/cloud-web.test.mjs` (modify, no change needed)
- Change: No source change. Run the full web check suite and existing tests.
- VERIFY: `node tests/cloud-web.test.mjs` -> expected: `cloud-web: OK`

## Definition of done
- [x] The web banner appears only outside Tauri and when no cloud token is stored.
- [x] The banner shows the localStorage warning, JSON export button, beta login button and install-API button.
- [x] The login modal sends the magic link request and exchanges a pasted link or code.
- [x] `node tests/cloud-web.test.mjs` prints `cloud-web: OK`.

## Blockers
(empty - the executor fills this section)
