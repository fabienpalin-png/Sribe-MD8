# Plan 008 - Update alert and in-app installer

Status: DONE

## Goal
Show a small alert when a newer version is published, check updates silently at startup, and let the desktop app download and launch the Windows update installer from one button.

## Context
- Frontend: `src/js/app.js`, `src/index.html`, `src/app.css`, `src/js/version.js`.
- Build files: `package.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`.
- Tauri: `src-tauri/src/lib.rs`, new `src-tauri/src/update_commands.rs`; system `curl.exe` downloads the installer, then the NSIS installer runs with `/S`.
- Server: `server/update.php` (build fallback must be empty so no false update).
- New app version: `8.0.1`, build `20261229-1600`.

## Files allowed
- create: `tests/update.test.mjs`
- create: `src-tauri/src/update_commands.rs`
- modify: `package.json`
- modify: `src-tauri/tauri.conf.json`
- modify: `src-tauri/Cargo.toml`
- modify: `src-tauri/src/lib.rs`
- modify: `src/js/version.js`
- modify: `server/update.php`
- modify: `src/index.html`
- modify: `src/app.css`
- modify: `src/js/app.js`

## Out of scope
- Tauri code signing, automatic release publishing, web auto-refresh.

## Steps

### [x] Step 1 - Bump version, fix update fallback, add test runner

- File: `package.json` (modify), `src-tauri/tauri.conf.json` (modify), `src-tauri/Cargo.toml` (modify), `src/js/version.js` (modify), `server/update.php` (modify), `tests/update.test.mjs` (create)
- Change: Change version `8.0.0` to `8.0.1` in `package.json`, `src-tauri/tauri.conf.json` and `src-tauri/Cargo.toml`. In `src/js/version.js` set:
```js
export const APP_VERSION = '8.0.1';
export const APP_BUILD = '20261229-1600';
```
In `server/update.php`, change the fallback `'build' => '20261228-cloud',` to `'build' => '',`.
Create `tests/update.test.mjs` with:
```js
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
    check('package version', pkg.version === '8.0.1');
    check('tauri version', conf.version === '8.0.1');
    check('cargo version', /version\s*=\s*"8\.0\.1"/.test(cargo));
    check('app version', version.includes("APP_VERSION = '8.0.1'") && version.includes("APP_BUILD = '20261229-1600'"));
    check('update fallback build', updatePhp.includes("'build' => '',"));
  },
  rust: () => {
    check('rust module declared', lib.includes('mod update_commands;'));
    check('rust command exposed', lib.includes('update_commands::md_update_install'));
    check('rust installer command', updater.includes('pub fn md_update_install') && updater.includes('curl') && updater.includes('ScribeMD-setup.exe'));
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
```
- VERIFY: `node tests/update.test.mjs versions` -> expected: `update: OK`

### [x] Step 2 - Add Rust installer command and register it

- File: `src-tauri/src/update_commands.rs` (create), `src-tauri/src/lib.rs` (modify)
- Change: Create `src-tauri/src/update_commands.rs`:
```rust
// Telechargement de l'installateur de mise a jour et lancement.
use std::time::Duration;

#[tauri::command]
pub fn md_update_install(app: tauri::AppHandle, url: String) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        let url = url.trim();
        if !url.starts_with("https://") {
            return Err("URL de mise a jour non securisee (HTTPS requis).".to_string());
        }
        let dir = std::env::temp_dir().join("scribemd8-updates");
        std::fs::create_dir_all(&dir).map_err(|e| format!("Dossier temporaire impossible : {}", e))?;
        let path = dir.join("ScribeMD-setup.exe");
        let output = std::process::Command::new("curl.exe")
            .args(["-L", "--fail", "--silent", "--show-error", "-o"])
            .arg(&path)
            .arg(url)
            .output()
            .map_err(|e| format!("Telechargement impossible : {}", e))?;
        if !output.status.success() {
            let err = String::from_utf8_lossy(&output.stderr).trim().to_string();
            return Err(format!("Telechargement impossible : {}", err));
        }
        let bytes = std::fs::read(&path).map_err(|e| format!("Lecture du fichier impossible : {}", e))?;
        if bytes.len() < 1024 || bytes[0] != b'M' || bytes[1] != b'Z' {
            return Err("Le fichier telecharge n'est pas un installateur Windows valide.".to_string());
        }
        std::process::Command::new(&path)
            .arg("/S")
            .spawn()
            .map_err(|e| format!("Lancement de l'installateur impossible : {}", e))?;
        let handle = app.clone();
        std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(500));
            handle.exit(0);
        });
        Ok(())
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (app, url);
        Err("Mise a jour automatique disponible uniquement sur Windows.".to_string())
    }
}
```
In `src-tauri/src/lib.rs`, add `mod update_commands;` after `mod fs_commands;` and add `update_commands::md_update_install,` to the `tauri::generate_handler![...]` list.
- VERIFY: `node tests/update.test.mjs rust` -> expected: `update: OK`

### [x] Step 3 - Add update alert banner and styles

- File: `src/index.html` (modify), `src/app.css` (modify)
- Change: In `src/index.html`, immediately after the closing `</div>` of `#web-local-banner` (before the comment `VUE ÉDITEUR`), insert:
```html
    <div class="update-alert hidden" id="update-alert" role="status">
      <span class="update-alert-text" id="update-alert-text">Mise a jour disponible.</span>
      <button class="btn btn-accent" id="update-alert-install-btn" type="button">Mettre a jour</button>
      <button class="btn btn-quiet" id="update-alert-close-btn" type="button">Plus tard</button>
    </div>
```
In the `#updates-card` section, change the download link label `Télécharger` to `Mettre à jour`.
Append to `src/app.css`:
```css
/* Alerte de mise a jour */
.update-alert {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 14px;
  background: #e6f0fb;
  border-bottom: 1px solid #c5d9ee;
  color: #1f3c5a;
  font-size: 11px;
}
html.dark .update-alert { background: #1f2c3a; border-color: #2f4257; color: #d7e6f7; }
.update-alert-text { flex: 1 1 auto; min-width: 0; }
.update-alert .btn { height: 24px; padding: 0 8px; font-size: 10px; }
```
- VERIFY: `node tests/update.test.mjs ui` -> expected: `update: OK`

### [x] Step 4 - Add update helpers and state

- File: `src/js/app.js` (modify)
- Change: Add `updateManifest: null, updateDismissed: '',` to `const state = {` near `cloudDevicesError`. In `loadSettings()` after `state.cloudConfig = await loadCloudConfig();` add:
```js
  state.updateDismissed = await storage.getSetting('update_dismissed_v1', '');
```
Insert these functions immediately before `async function checkForUpdates()`:
```js
function isUpdateNewer(manifest) {
  if (!manifest) return false;
  const cmp = compareVersions(manifest.version, APP_VERSION);
  if (cmp > 0) return true;
  return cmp === 0 && Boolean(manifest.build) && manifest.build !== APP_BUILD;
}

function updateKey(manifest) {
  return manifest ? (manifest.version || '') + '|' + (manifest.build || '') : '';
}

function setUpdateAlert(manifest) {
  const alertEl = $('update-alert');
  if (!alertEl) return;
  if (!manifest || !isUpdateNewer(manifest) || state.updateDismissed === updateKey(manifest)) {
    alertEl.classList.add('hidden');
    return;
  }
  const text = $('update-alert-text');
  if (text) {
    const build = manifest.build ? ' (' + manifest.build + ')' : '';
    text.textContent = 'Mise a jour disponible : ' + (manifest.version || '?') + build + (manifest.notes ? ' — ' + manifest.notes : '');
  }
  const installBtn = $('update-alert-install-btn');
  if (installBtn) installBtn.classList.toggle('hidden', !manifest.download_url);
  alertEl.classList.remove('hidden');
}

async function dismissUpdateAlert() {
  const manifest = state.updateManifest;
  if (!manifest) return;
  state.updateDismissed = updateKey(manifest);
  await storage.setSetting('update_dismissed_v1', state.updateDismissed);
  setUpdateAlert(manifest);
}

async function runUpdateInstall() {
  const manifest = state.updateManifest;
  const status = $('update-status');
  if (!manifest || !manifest.download_url) {
    if (status) {
      status.textContent = 'Aucun lien de telechargement publie pour cette mise a jour.';
      status.className = 'tool-status is-error';
    }
    return;
  }
  const url = manifest.download_url;
  if (isTauriApp() && window.__TAURI__ && window.__TAURI__.core) {
    if (status) {
      status.textContent = 'Telechargement de la mise a jour...';
      status.className = 'tool-status is-busy';
    }
    try {
      await window.__TAURI__.core.invoke('md_update_install', { url: url });
      if (status) {
        status.textContent = 'Installation lancee... L application va se fermer.';
        status.className = 'tool-status is-busy';
      }
    } catch (error) {
      const message = String(error && error.message ? error.message : error);
      if (status) {
        status.textContent = 'Mise a jour impossible : ' + message;
        status.className = 'tool-status is-error';
      }
      await infoDialog('Mise a jour impossible', message);
    }
  } else {
    window.open(url, '_blank', 'noopener');
  }
}
```
- VERIFY: `node tests/update.test.mjs logic` -> expected: `update: OK`

### [x] Step 5 - Replace checkForUpdates and wire startup check

- File: `src/js/app.js` (modify)
- Change: Replace the entire `async function checkForUpdates()` function (from `async function checkForUpdates() {` through its closing `}` before `const CMD_SHORTCUT_ACTIONS`) with:
```js
async function checkForUpdates(options) {
  const opts = options || {};
  const silent = Boolean(opts.silent);
  const status = $('update-status');
  const notes = $('update-notes');
  const download = $('update-download-btn');
  if (!silent) {
    if (status) {
      status.textContent = 'Recherche des mises a jour...';
      status.className = 'tool-status is-busy';
    }
    if (notes) notes.textContent = '';
    if (download) download.classList.add('hidden');
  }
  const endpoints = updateEndpoints();
  let found = null;
  let lastError = '';
  for (let i = 0; i < endpoints.length; i++) {
    try {
      found = await fetchUpdateManifest(endpoints[i]);
      break;
    } catch (error) {
      lastError = String(error && error.message ? error.message : error);
    }
  }
  if (!found) {
    if (!silent) {
      state.updateManifest = null;
      setUpdateAlert(null);
      if (status) {
        status.textContent = 'Serveur de mise a jour injoignable (Pi/OVH). ' + lastError;
        status.className = 'tool-status is-error';
      }
    }
    return;
  }
  const newer = isUpdateNewer(found);
  state.updateManifest = newer ? found : null;
  setUpdateAlert(found);
  if (notes) notes.textContent = found.notes || '';
  if (newer) {
    if (status) {
      status.textContent = 'Mise a jour disponible : version ' + found.version + (found.build ? ' (' + found.build + ')' : '') + '.';
      status.className = 'tool-status is-warn';
    }
    if (download) {
      if (found.download_url) {
        download.href = found.download_url;
        download.classList.remove('hidden');
      } else {
        download.classList.add('hidden');
      }
    }
  } else if (compareVersions(found.version, APP_VERSION) < 0) {
    if (status) {
      status.textContent = 'Version publiee anterieure (' + found.version + '). Version actuelle conservee : ' + APP_VERSION + '.';
      status.className = 'tool-status is-ok';
    }
    if (download) download.classList.add('hidden');
  } else {
    if (status) {
      status.textContent = 'Application a jour : version ' + APP_VERSION + ' (' + APP_BUILD + ').';
      status.className = 'tool-status is-ok';
    }
    if (download) download.classList.add('hidden');
  }
}
```
In `init()`, after `setupCloudDeepLink();` add:
```js
  setTimeout(function () { checkForUpdates({ silent: true }); }, 2500);
```
- VERIFY: `node tests/update.test.mjs check` -> expected: `update: OK`

### [x] Step 6 - Bind update buttons and run all checks

- File: `src/js/app.js` (modify)
- Change: Replace:
```js
  const updateCheckBtn = $('update-check-btn');
  if (updateCheckBtn) updateCheckBtn.addEventListener('click', checkForUpdates);
```
with:
```js
  const updateCheckBtn = $('update-check-btn');
  if (updateCheckBtn) updateCheckBtn.addEventListener('click', function () { checkForUpdates({ silent: false }); });
  const updateInstallBtn = $('update-alert-install-btn');
  if (updateInstallBtn) updateInstallBtn.addEventListener('click', runUpdateInstall);
  const updateCloseBtn = $('update-alert-close-btn');
  if (updateCloseBtn) updateCloseBtn.addEventListener('click', dismissUpdateAlert);
  const updateDownloadBtn = $('update-download-btn');
  if (updateDownloadBtn) {
    updateDownloadBtn.addEventListener('click', function (event) {
      event.preventDefault();
      runUpdateInstall();
    });
  }
```
- VERIFY: `node tests/update.test.mjs` -> expected: `update: OK`

## Definition of done
- [ ] Version is 8.0.1 / build 20261229-1600 everywhere and the update manifest fallback has an empty build.
- [ ] `md_update_install` downloads an HTTPS installer and launches it on Windows.
- [ ] A small update alert appears when a newer version is published and can be dismissed until the next version.
- [ ] The update card and alert button trigger the installer download.
- [ ] A silent check runs at startup.
- [ ] `node tests/update.test.mjs` prints `update: OK`.

## Blockers
(empty - the executor fills this section)
