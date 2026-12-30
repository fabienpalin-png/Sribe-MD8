import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mediaRefsInMarkdown, collectMediaReferences, mediaLockedBy } from '../src/js/media-lock.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const app = fs.readFileSync(path.join(root, 'src/js/app.js'), 'utf8');
const css = fs.readFileSync(path.join(root, 'src/app.css'), 'utf8');

let failures = 0;
const check = (name, ok) => { if (!ok) { failures += 1; console.log('FAIL ' + name); } };

const refs = mediaRefsInMarkdown('![A](img:img_1) et [PDF](file:file_1) ![B](img:img_1)');
check('extrait images dedupliquees', refs.images.length === 1 && refs.images[0] === 'img_1');
check('extrait fichiers dedupliques', refs.files.length === 1 && refs.files[0] === 'file_1');
const docs = [
  { id: 'd1', title: 'Doc A', markdown: '![A](img:img_1) [PDF](file:file_1)', deletedAt: null },
  { id: 'd2', title: 'Doc B', markdown: '![A](img:img_1)', deletedAt: null },
  { id: 'd3', title: 'Corbeille', markdown: '![C](img:img_only_trash) [PDF](file:file_1)', deletedAt: 123 }
];
const table = collectMediaReferences(docs);
check('image referencee par deux docs actifs', mediaLockedBy('image', 'img_1', table).join(',') === 'Doc A,Doc B');
check('fichier reference par un doc actif', mediaLockedBy('file', 'file_1', table).join(',') === 'Doc A');
check('doc en corbeille ignore', mediaLockedBy('image', 'img_only_trash', table).length === 0);
check('media non reference libre', mediaLockedBy('image', 'img_2', table).length === 0 && mediaLockedBy('file', 'file_2', table).length === 0);
check('markdown vide', mediaRefsInMarkdown('').images.length === 0 && mediaRefsInMarkdown(null).files.length === 0);
check('pas de collision entre types', mediaLockedBy('image', 'file_1', table).length === 0 && mediaLockedBy('file', 'img_1', table).length === 0);
check('import module', app.includes("from './media-lock.js?v=8.0.3i'"));
check('calcul des references', app.includes('async function loadMediaReferences()'));
check('garde image', app.includes("mediaLockedBy('image', id, await loadMediaReferences())"));
check('garde fichier', app.includes("mediaLockedBy('file', id, await loadMediaReferences())"));
check('bouton verrouille', app.includes("'Verrouillé'") && app.includes('disabled title='));
check('styles verrou', css.includes('.media-lock-note') && css.includes('.is-locked'));

if (failures > 0) {
  console.log('media-lock: ' + failures + ' FAILURE(S)');
  process.exit(1);
}
console.log('media-lock: OK');
