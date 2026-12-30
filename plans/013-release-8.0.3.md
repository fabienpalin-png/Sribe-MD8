# Plan 013 - Version bump 8.0.3 (desktop + web)

Status: DONE

## Goal
Bump ScribeMD from 8.0.2 to 8.0.3 (build 20261229-2200), update every versioned asset query string (including the 8.0.2b/8.0.2c cache-busting suffixes) and update the tests and site download URL that reference the old version.

## Context
- App version constants are in `src/js/version.js` (`APP_VERSION`, `APP_BUILD`).
- Asset query strings in `src/index.html`, `src/js/app.js`, `src/js/cloud.js`, `src/js/convert.js` currently use `?v=8.0.2`, `?v=8.0.2b` or `?v=8.0.2c`; all must become `?v=8.0.3`.
- Tests `tests/update.test.mjs`, `tests/update-web.test.mjs`, `tests/cloud-ui.test.mjs` assert the current version.
- The Windows installer will be built as 8.0.3 after this plan and published on OVH.

## Files allowed
- modify: `src/js/version.js`
- modify: `package.json`
- modify: `src-tauri/tauri.conf.json`
- modify: `src-tauri/Cargo.toml`
- modify: `src-tauri/Cargo.lock`
- modify: `package-lock.json`
- modify: `site/config.js`
- modify: `src/index.html`
- modify: `src/js/app.js`
- modify: `src/js/cloud.js`
- modify: `src/js/convert.js`
- modify: `tests/update.test.mjs`
- modify: `tests/update-web.test.mjs`
- modify: `tests/cloud-ui.test.mjs`

## Out of scope
- Build of the installer, deployment, database release publication.

## Steps

### [x] Step 1 - Bump version constants and package metadata

- File: `src/js/version.js`, `package.json`, `src-tauri/tauri.conf.json` (modify)
- Change: In `src/js/version.js` set `APP_VERSION = '8.0.3'` and `APP_BUILD = '20261229-2200'`. In `package.json` replace `"version": "8.0.2"` with `"version": "8.0.3"`. In `src-tauri/tauri.conf.json` replace `"version": "8.0.2"` with `"version": "8.0.3"`.
- VERIFY: `Select-String -Path src\js\version.js -Pattern "APP_VERSION = '8.0.3'" | Select-Object -First 1 | ForEach-Object { 'version=ok' }` -> expected: `version=ok`

### [x] Step 2 - Bump Cargo, Cargo.lock and package-lock versions

- File: `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock`, `package-lock.json` (modify)
- Change: In `src-tauri/Cargo.toml` replace `version = "8.0.2"` with `version = "8.0.3"`. In `src-tauri/Cargo.lock`, in the `name = "scribemd8"` package block, replace `version = "8.0.2"` with `version = "8.0.3"`. In `package-lock.json` replace both `"version": "8.0.2"` with `"version": "8.0.3"`.
- VERIFY: `Select-String -Path src-tauri\Cargo.toml -Pattern 'version = "8.0.3"' | Select-Object -First 1 | ForEach-Object { 'cargo=ok' }` -> expected: `cargo=ok`

### [x] Step 3 - Update site download URL and update test expectations

- File: `site/config.js`, `tests/update.test.mjs` (modify)
- Change: In `site/config.js` replace `ScribeMD_8.0.2_x64-setup.exe` with `ScribeMD_8.0.3_x64-setup.exe`. In `tests/update.test.mjs`, replace every `8.0.2` with `8.0.3`, every `8\.0\.2` with `8\.0\.3`, and `20261229-1700` with `20261229-2200`.
- VERIFY: `node tests\update.test.mjs versions` -> expected: `update: OK`

### [x] Step 4 - Version HTML and app asset query strings

- File: `src/index.html`, `src/js/app.js` (modify)
- Change: In both files replace every `?v=8.0.2c` with `?v=8.0.3`, every `?v=8.0.2b` with `?v=8.0.3`, and every `?v=8.0.2` with `?v=8.0.3`.
- VERIFY: `Select-String -Path src\index.html,src\js\app.js -Pattern '\?v=8\.0\.2' | Measure-Object | ForEach-Object { if ($_.Count -eq 0) { 'assets=ok' } }` -> expected: `assets=ok`

### [x] Step 5 - Version cloud and convert asset query strings

- File: `src/js/cloud.js`, `src/js/convert.js` (modify)
- Change: In both files replace every `?v=8.0.2` with `?v=8.0.3`.
- VERIFY: `Select-String -Path src\js\cloud.js,src\js\convert.js -Pattern '\?v=8\.0\.2' | Measure-Object | ForEach-Object { if ($_.Count -eq 0) { 'assets2=ok' } }` -> expected: `assets2=ok`

### [x] Step 6 - Update web and cloud UI test expectations

- File: `tests/update-web.test.mjs`, `tests/cloud-ui.test.mjs` (modify)
- Change: In `tests/update-web.test.mjs` replace every `8.0.2c` with `8.0.3`, every `8.0.2b` with `8.0.3`, and every `8.0.2` with `8.0.3`. In `tests/cloud-ui.test.mjs` replace every `?v=8.0.2` with `?v=8.0.3`.
- VERIFY: `node tests\update-web.test.mjs` -> expected: `update-web: OK`

### [x] Step 7 - Run update tests

- File: `tests/update.test.mjs` (modify, no change needed)
- Change: No source change. Run the update test suite after the bump.
- VERIFY: `node tests\update.test.mjs` -> expected: `update: OK`

### [x] Step 8 - Run cloud UI tests

- File: `tests/cloud-ui.test.mjs` (modify, no change needed)
- Change: No source change. Run the cloud UI test suite after the bump.
- VERIFY: `node tests\cloud-ui.test.mjs` -> expected: `cloud-ui: OK`

## Definition of done
- [ ] All version metadata says 8.0.3 and build 20261229-2200.
- [ ] All browsers/desktop assets use `?v=8.0.3` asset URLs.
- [ ] Version, update-web and cloud-ui tests pass.

## Blockers
(empty - the executor fills this section)
