# Plan 009 - Web auto-update cache busting

Status: DONE

## Goal
Make the OVH web version always load the latest assets after a deployment: add no-cache headers, version every module import with `?v=8.0.1`, and keep the update alert/startup check for the Tauri desktop app only.

## Context
- Web files: `src/index.html`, `src/js/app.js`, `src/js/cloud.js`, `src/js/convert.js`, `server/.htaccess`.
- Desktop-only alert logic: `src/js/app.js` (`setUpdateAlert`, `init`).
- Note: `src/js/dictionary.js` is module-preloaded and must use the same query string as its dynamic import.

## Files allowed
- create: `tests/update-web.test.mjs`
- modify: `server/.htaccess`
- modify: `src/index.html`
- modify: `src/js/app.js`
- modify: `src/js/cloud.js`
- modify: `src/js/convert.js`

## Out of scope
- Server update release, installer build, mini-site.

## Steps

### [x] Step 1 - Add no-cache headers and web-update test

- File: `server/.htaccess` (modify), `tests/update-web.test.mjs` (create)
- Change: In `server/.htaccess`, after the existing `FilesMatch` block, append:
```apache
<IfModule mod_headers.c>
  <FilesMatch "\.(html|js|css)$">
    Header set Cache-Control "no-cache, must-revalidate"
    Header set Pragma "no-cache"
    Header set Expires "0"
  </FilesMatch>
</IfModule>
```
Create `tests/update-web.test.mjs`:
```js
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const htaccess = read('server/.htaccess');
const html = read('src/index.html');
const app = read('src/js/app.js');
const cloud = read('src/js/cloud.js');
const convert = read('src/js/convert.js');

let failures = 0;
const check = (name, ok) => { if (!ok) { failures += 1; console.log('FAIL ' + name); } };

const groups = {
  cacheHeaders: () => {
    check('htaccess no-cache', htaccess.includes('Cache-Control') && htaccess.includes('no-cache, must-revalidate'));
    check('htaccess html/js/css', htaccess.includes('html|js|css'));
  },
  html: () => {
    check('html versioned app.js', html.includes('js/app.js?v=8.0.1'));
    check('html versioned css', html.includes('app.css?v=8.0.1'));
    check('html versioned dictionary', html.includes('js/dictionary.js?v=8.0.1'));
  },
  modules: () => {
    check('app markdown import', app.includes("from './markdown.js?v=8.0.1'"));
    check('app cloud imports', app.includes("from './cloud.js?v=8.0.1'") && app.includes("from './cloud-auth.js?v=8.0.1'"));
    check('app version import', app.includes("from './version.js?v=8.0.1'"));
    check('app dynamic imports', app.includes("import('./grammar.js?v=8.0.1')") && app.includes("import('./synonyms.js?v=8.0.1')") && app.includes("import('./lexique.js?v=8.0.1')") && app.includes("import('./dictionary.js?v=8.0.1')"));
    check('cloud-auth import', cloud.includes("from './cloud-auth.js?v=8.0.1'"));
    check('convert imports', convert.includes("from './markdown.js?v=8.0.1'") && convert.includes("from './zip.js?v=8.0.1'"));
  },
  desktop: () => {
    check('alert desktop only', app.includes('if (!isTauriApp()'));
    check('startup check desktop only', app.includes("if (isTauriApp()) {\n    setTimeout(function () { checkForUpdates({ silent: true }); }, 2500);"));
  }
};

const order = ['cacheHeaders', 'html', 'modules', 'desktop'];
const mode = process.argv[2] || 'all';
if (mode === 'all') {
  for (const key of order) groups[key]();
} else {
  const idx = order.indexOf(mode);
  if (idx < 0) { console.log('unknown mode: ' + mode); process.exit(2); }
  for (let i = 0; i <= idx; i++) groups[order[i]]();
}
if (failures > 0) {
  console.log('update-web: ' + failures + ' FAILURE(S)');
  process.exit(1);
}
console.log('update-web: OK');
```
- VERIFY: `node tests/update-web.test.mjs cacheHeaders` -> expected: `update-web: OK`

### [x] Step 2 - Version HTML asset references

- File: `src/index.html` (modify)
- Change: Replace `href="js/dictionary.js"` with `href="js/dictionary.js?v=8.0.1"`, `href="app.css"` with `href="app.css?v=8.0.1"`, and `src="js/app.js"` with `src="js/app.js?v=8.0.1"`.
- VERIFY: `node tests/update-web.test.mjs html` -> expected: `update-web: OK`

### [x] Step 3 - Version module imports

- File: `src/js/app.js` (modify), `src/js/cloud.js` (modify), `src/js/convert.js` (modify)
- Change: In `src/js/app.js`, append `?v=8.0.1` to every module import path in the static import section: `./markdown.js`, `./storage.js`, `./diff.js`, `./zip.js`, `./convert.js`, `./shortcuts.js`, `./cloud.js`, `./cloud-auth.js`, `./version.js`, `./stats.js`, `./prediction.js`. Change the dynamic imports to `import('./grammar.js?v=8.0.1')`, `import('./synonyms.js?v=8.0.1')`, `import('./lexique.js?v=8.0.1')`, `import('./dictionary.js?v=8.0.1')`. Leave the fallback `./grammar.js?v=' + Date.now()` line unchanged.
In `src/js/cloud.js`, change `from './cloud-auth.js'` to `from './cloud-auth.js?v=8.0.1'`.
In `src/js/convert.js`, change `from './markdown.js'` to `from './markdown.js?v=8.0.1'` and `from './zip.js'` to `from './zip.js?v=8.0.1'`.
- VERIFY: `node tests/update-web.test.mjs modules` -> expected: `update-web: OK`

### [x] Step 4 - Limit update alert and startup check to desktop app

- File: `src/js/app.js` (modify)
- Change: In `setUpdateAlert`, replace `if (!manifest || !isUpdateNewer(manifest) || state.updateDismissed === updateKey(manifest)) {` with `if (!isTauriApp() || !manifest || !isUpdateNewer(manifest) || state.updateDismissed === updateKey(manifest)) {`.
In `init()`, replace:
```js
  setTimeout(function () { checkForUpdates({ silent: true }); }, 2500);
```
with:
```js
  if (isTauriApp()) {
    setTimeout(function () { checkForUpdates({ silent: true }); }, 2500);
  }
```
- VERIFY: `node tests/update-web.test.mjs desktop` -> expected: `update-web: OK`

### [x] Step 5 - Run all web-update and global checks

- File: `tests/update-web.test.mjs` (modify, no change needed)
- Change: No source change. Run all update/web checks.
- VERIFY: `node tests/update-web.test.mjs` -> expected: `update-web: OK`

## Definition of done
- [x] `.htaccess` sends `no-cache, must-revalidate` for HTML/JS/CSS.
- [x] HTML and JS imports are versioned with `?v=8.0.1`.
- [x] The update alert and startup check only run in the desktop Tauri app.
- [x] `node tests/update-web.test.mjs` prints `update-web: OK`.

## Blockers
(empty - the executor fills this section)
