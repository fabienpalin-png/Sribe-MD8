# Plan 006 - Tauri scribemd8 deep link

Status: DONE

## Goal
Register the `scribemd8` URL scheme in the Tauri app and forward incoming `scribemd8://login?token=...` links to the frontend, where they prefill and connect via the magic-link flow (code fallback remains available).

## Context
- Tauri 2 app: `src-tauri/Cargo.toml`, `src-tauri/tauri.conf.json`, `src-tauri/src/lib.rs`, `src/js/app.js`.
- Plugins: `tauri-plugin-deep-link` 2.x and `tauri-plugin-single-instance` 2.x with the `deep-link` feature.
- The frontend already has `cloudConnect()` and `OVH_BETA_SERVER_URL` (`https://arts-vivants.fr/MD8-Cloud`).
- No frontend UI markup changes.

## Files allowed
- create: `tests/cloud-tauri.test.mjs`
- modify: `src-tauri/Cargo.toml`
- modify: `src-tauri/tauri.conf.json`
- modify: `src-tauri/src/lib.rs`
- modify: `src/js/app.js`

## Out of scope
- Building/installing the Windows binary, server files, web banner.

## Steps

### [x] Step 1 - Add deep-link plugin dependencies, config and test skeleton

- File: `src-tauri/Cargo.toml` (modify), `src-tauri/tauri.conf.json` (modify), `tests/cloud-tauri.test.mjs` (create)
- Change: In `src-tauri/Cargo.toml`, add these dependencies after the `rusqlite` dependency line:
```toml
tauri-plugin-deep-link = "2"
tauri-plugin-single-instance = { version = "2", features = ["deep-link"] }
```
In `src-tauri/tauri.conf.json`, add a top-level `plugins` object after the `app` object:
```json
  "plugins": {
    "deep-link": {
      "desktop": {
        "schemes": ["scribemd8"]
      }
    }
  },
```
Create `tests/cloud-tauri.test.mjs` with:
```js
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
```
- VERIFY: `node tests/cloud-tauri.test.mjs config` -> expected: `cloud-tauri: OK`

### [x] Step 2 - Register plugins and forward deep links in Rust

- File: `src-tauri/src/lib.rs` (modify)
- Change: Replace `use tauri::{Manager, State};` with:
```rust
use tauri::{Emitter, Manager, State};
#[cfg(desktop)]
use tauri_plugin_deep_link::DeepLinkExt;
```
Add this command immediately before `#[cfg_attr(mobile, tauri::mobile_entry_point)]`:
```rust
#[tauri::command]
fn md8_deep_link_startup(app: tauri::AppHandle) -> Vec<String> {
    #[cfg(desktop)]
    {
        app.deep_link()
            .get_current()
            .ok()
            .flatten()
            .map(|urls| urls.into_iter().map(|url| url.to_string()).collect())
            .unwrap_or_default()
    }
    #[cfg(not(desktop))]
    {
        let _ = app;
        Vec::new()
    }
}
```
Replace the entire `pub fn run()` function with:
```rust
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default();
    #[cfg(desktop)]
    let builder = builder.plugin(tauri_plugin_single_instance::init(|_app, _args, _cwd| {}));
    builder
        .plugin(tauri_plugin_deep_link::init())
        .setup(|app| {
            let conn = open_db(app.handle()).map_err(|e| Box::<dyn std::error::Error>::from(e))?;
            app.manage(DbState(Mutex::new(conn)));
            #[cfg(desktop)]
            {
                let handle = app.handle().clone();
                app.deep_link().on_open_url(move |event| {
                    let urls: Vec<String> = event.urls().into_iter().map(|url| url.to_string()).collect();
                    if !urls.is_empty() {
                        let _ = handle.emit("md8-deep-link", urls);
                    }
                });
                let _ = app.deep_link().register_all();
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            md_docs_list,
            md_doc_load,
            md_doc_save,
            md_doc_trash,
            md_doc_restore,
            md_doc_delete,
            md_doc_pin,
            md_setting_get,
            md_setting_set,
            fs_commands::md_file_open_dialog,
            fs_commands::md_file_save_dialog,
            fs_commands::md_file_read,
            fs_commands::md_file_write,
            fs_commands::md_folder_pick_dialog,
            md8_deep_link_startup
        ])
        .run(tauri::generate_context!())
        .expect("erreur au demarrage de ScribeMD 8");
}
```
- VERIFY: `node tests/cloud-tauri.test.mjs rust` -> expected: `cloud-tauri: OK`

### [x] Step 3 - Handle deep links in the frontend

- File: `src/js/app.js` (modify)
- Change: Insert these two functions immediately before `async function buildLocalWorkspace()`:
```js
function handleCloudDeepLink(url) {
  const value = String(url || '').trim();
  if (!/^scribemd8:\/\//i.test(value)) return;
  const cfg = state.cloudConfig || {};
  cfg.serverMode = 'beta';
  cfg.url = OVH_BETA_SERVER_URL;
  const urlInput = $('cloud-url');
  if (urlInput) urlInput.value = OVH_BETA_SERVER_URL;
  const linkInput = $('cloud-login-link');
  if (linkInput) linkInput.value = value;
  renderCloudPanel();
  cloudConnect();
}

function setupCloudDeepLink() {
  if (!isTauriApp() || !window.__TAURI__ || !window.__TAURI__.core) return;
  const invoke = window.__TAURI__.core.invoke;
  if (typeof invoke === 'function') {
    Promise.resolve(invoke('md8_deep_link_startup')).then(function (urls) {
      if (Array.isArray(urls)) urls.forEach(handleCloudDeepLink);
    }).catch(function () {});
  }
  if (window.__TAURI__.event && typeof window.__TAURI__.event.listen === 'function') {
    Promise.resolve(window.__TAURI__.event.listen('md8-deep-link', function (event) {
      const urls = event && event.payload;
      if (Array.isArray(urls)) urls.forEach(handleCloudDeepLink);
      else if (typeof urls === 'string') handleCloudDeepLink(urls);
    })).catch(function () {});
  }
}

```
In `init()`, replace:
```js
  setupCloudAutoSync();
```
with:
```js
  setupCloudAutoSync();
  setupCloudDeepLink();
```
- VERIFY: `node tests/cloud-tauri.test.mjs js` -> expected: `cloud-tauri: OK`

### [x] Step 4 - Run all deep-link checks

- File: `tests/cloud-tauri.test.mjs` (modify, no change needed)
- Change: No source change. Run the full Tauri check suite.
- VERIFY: `node tests/cloud-tauri.test.mjs` -> expected: `cloud-tauri: OK`

## Definition of done
- [x] `tauri-plugin-deep-link` and `tauri-plugin-single-instance` (with `deep-link`) are declared.
- [x] `tauri.conf.json` registers the `scribemd8` scheme.
- [x] Rust registers both plugins, forwards URL events to `md8-deep-link`, and exposes `md8_deep_link_startup`.
- [x] Frontend pre-fills the magic link from `scribemd8://` and calls the exchange flow.
- [x] `node tests/cloud-tauri.test.mjs` prints `cloud-tauri: OK`.

## Blockers
(empty - the executor fills this section)
