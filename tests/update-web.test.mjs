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
    check('htaccess no-cache', htaccess.includes('Cache-Control') && htaccess.includes('no-cache, no-store, must-revalidate'));
    check('htaccess html/js/css', htaccess.includes('html|js|css'));
  },
  html: () => {
    check('html versioned app.js', html.includes('js/app.js?v=8.0.3i'));
    check('html versioned css', html.includes('app.css?v=8.0.3i'));
    check('html versioned dictionary', html.includes('js/dictionary.js?v=8.0.3i'));
  },
  modules: () => {
    check('app markdown import', app.includes("from './markdown.js?v=8.0.3i'"));
    check('app cloud imports', app.includes("from './cloud.js?v=8.0.3i'") && app.includes("from './cloud-auth.js?v=8.0.3i'"));
    check('app version import', app.includes("from './version.js?v=8.0.3i'"));
    check('app dynamic imports', app.includes("import('./grammar.js?v=8.0.3i')") && app.includes("import('./synonyms.js?v=8.0.3i')") && app.includes("import('./lexique.js?v=8.0.3i')") && app.includes("import('./dictionary.js?v=8.0.3i')"));
    check('cloud-auth import', cloud.includes("from './cloud-auth.js?v=8.0.3i'"));
    check('convert imports', convert.includes("from './markdown.js?v=8.0.3i'") && convert.includes("from './zip.js?v=8.0.3i'"));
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
