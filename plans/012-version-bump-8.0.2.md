# Plan 012 - Version bump 8.0.2

Status: DONE

## Goal
Bump the app version from 8.0.1 to 8.0.2 (build 20261229-1700), update every versioned asset query string and update the tests/site config that reference the old version.

## Context
- App version constants are in `src/js/version.js`.
- Asset query strings use `?v=8.0.1` in `src/index.html`, `src/js/app.js`, `src/js/cloud.js`, `src/js/convert.js`.
- Tests `tests/update.test.mjs`, `tests/update-web.test.mjs`, `tests/cloud-ui.test.mjs` assert the current version.
- The Windows installer will be built as 8.0.2 after this plan.

## Files allowed
- modify: `src/js/version.js`
- modify: `package.json`
- modify: `src-tauri/tauri.conf.json`
- modify: `src-tauri/Cargo.toml`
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
- Server release page, build, deployment.

## Steps

### [x] Step 1 - Bump version constants and package metadata

- File: `src/js/version.js`, `package.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`, `package-lock.json`, `site/config.js` (modify)
- Change: In `src/js/version.js` set `APP_VERSION = '8.0.2'` and `APP_BUILD = '20261229-1700'`. Replace `"version": "8.0.1"` with `"version": "8.0.2"` in `package.json` and `src-tauri/tauri.conf.json`. In `src-tauri/Cargo.toml` replace `version = "8.0.1"` with `version = "8.0.2"`. In `package-lock.json` replace both root `"version": "8.0.1"` occurrences with `"version": "8.0.2"`. In `site/config.js` replace `ScribeMD_8.0.1_x64-setup.exe` with `ScribeMD_8.0.2_x64-setup.exe`.
- VERIFY: `Select-String -Path src\js\version.js -Pattern '8.0.2' | Select-Object -First 1 | ForEach-Object { 'version=ok' }` -> expected: `version=ok`

### [x] Step 2 - Version every asset query string

- File: `src/index.html`, `src/js/app.js`, `src/js/cloud.js`, `src/js/convert.js` (modify)
- Change: Replace every occurrence of `?v=8.0.1` with `?v=8.0.2` in all four files.
- VERIFY: `Select-String -Path src\index.html -Pattern 'v=8.0.2' | Select-Object -First 1 | ForEach-Object { 'assets=ok' }` -> expected: `assets=ok`

### [x] Step 3 - Update test expectations and run version check

- File: `tests/update.test.mjs`, `tests/update-web.test.mjs`, `tests/cloud-ui.test.mjs` (modify)
- Change: In `tests/update.test.mjs` replace all `8.0.1` with `8.0.2` and replace `20261229-1600` with `20261229-1700`. In `tests/update-web.test.mjs` replace all `?v=8.0.1` with `?v=8.0.2`. In `tests/cloud-ui.test.mjs` replace `?v=8.0.1` with `?v=8.0.2`.
- VERIFY: `node tests/update.test.mjs versions` -> expected: `update: OK`

### [x] Step 4 - Run web update test after version bump

- File: `tests/update-web.test.mjs` (modify, no change needed)
- Change: No source change. Run the web update test after the bump.
- VERIFY: `node tests/update-web.test.mjs` -> expected: `update-web: OK`

## Definition of done
- [x] All version metadata says 8.0.2 and build 20261229-1700.
- [x] All browsers use `?v=8.0.2` asset URLs.
- [x] Version tests pass.

## Blockers
(empty - the executor fills this section)
