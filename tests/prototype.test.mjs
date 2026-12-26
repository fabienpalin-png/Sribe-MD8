// Auto-checks du socle prototype ScribeMD 8.
// Run: node tests/prototype.test.mjs
import {
  escapeHtml, renderInline, detectPrefixTransform, parseMarkdown,
  blocksToMarkdown, blocksToHtml, tocFromBlocks, countWords
} from '../src/js/markdown.js';

let failures = 0;
let total = 0;
function check(name, condition) {
  total += 1;
  if (!condition) {
    failures += 1;
    console.log('FAIL ' + name);
  }
}

// --- Markdown pur -------------------------------------------------
check('escape html', escapeHtml('<a href="x">&') === '&lt;a href=&quot;x&quot;&gt;&amp;');
check('inline bold', renderInline('**gras**') === '<strong>gras</strong>');
check('inline italic', renderInline('*italique*') === '<em>italique</em>');
check('inline code', renderInline('`code`') === '<code>code</code>');
check('inline link', renderInline('[site](https://example.org)') === '<a href="https://example.org" target="_blank" rel="noopener">site</a>');
check('inline rejects javascript', renderInline('[x](javascript:alert(1))').indexOf('href') === -1);
check('inline escape before format', renderInline('**<b>**') === '<strong>&lt;b&gt;</strong>');

// --- Transformations a la frappe ----------------------------------
check('prefix h1', JSON.stringify(detectPrefixTransform('# ')) === JSON.stringify({ type: 'h1', rest: '' }));
check('prefix h2', detectPrefixTransform('## Titre').type === 'h2' && detectPrefixTransform('## Titre').rest === 'Titre');
check('prefix quote', detectPrefixTransform('> ').type === 'quote');
check('prefix list', detectPrefixTransform('- item').type === 'li');
check('prefix hr', detectPrefixTransform('---').type === 'hr');
check('prefix normal', detectPrefixTransform('bonjour') === null);
check('prefix null', detectPrefixTransform(null) === null);

// --- Parse / serialize --------------------------------------------
const sample = [
  '# Titre 1',
  '',
  '## Sous-titre',
  '',
  'Un paragraphe avec **gras** et *italique*.',
  '',
  '> Une citation',
  '',
  '- premier',
  '- second',
  '',
  '---',
  ''
].join('\n');
const blocks = parseMarkdown(sample);
check('parse count', blocks.length === 7);
check('parse types', blocks.map(b => b.type).join(',') === 'h1,h2,p,quote,li,li,hr');
check('parse inline kept', blocks[2].text === 'Un paragraphe avec **gras** et *italique*.');
const roundTrip = blocksToMarkdown(blocks);
check('roundtrip', roundTrip === sample.trim());
check('parse empty yields one p', parseMarkdown('').length === 1 && parseMarkdown('')[0].type === 'p');
check('parse crlf', parseMarkdown('a\r\n\r\nb')[1].text === 'b');

// --- HTML et sommaire ---------------------------------------------
check('blocksToHtml headings', blocksToHtml(blocks).includes('data-type="h2"'));
check('blocksToHtml hr non editable', blocksToHtml(blocks).includes('contenteditable="false"'));
const toc = tocFromBlocks(blocks);
check('toc items', toc.length === 2 && toc[0].level === 1 && toc[1].text === 'Sous-titre');
check('toc ignores paragraphs', toc.every(item => item.text !== 'Une citation'));
check('word count', countWords(parseMarkdown('un deux trois')) === 3);
check('word count empty', countWords(parseMarkdown('')) === 0);

// --- Storage fallback (localStorage) ------------------------------
const mem = {};
globalThis.localStorage = {
  getItem: k => (Object.prototype.hasOwnProperty.call(mem, k) ? mem[k] : null),
  setItem: (k, v) => { mem[k] = String(v); },
  removeItem: k => { delete mem[k]; }
};
const { storage, newId } = await import('../src/js/storage.js');
await storage.init();
const id = newId('doc');
check('newId prefix', id.startsWith('doc_'));
const saved = await storage.saveDoc({ id, title: 'Test', markdown: '# Test\n\nBonjour', createdAt: 1000, updatedAt: 2000 });
check('save returns doc', saved.id === id && saved.title === 'Test' && saved.markdown === '# Test\n\nBonjour');
const listed = await storage.listDocs(false);
check('list contains doc', listed.length === 1 && listed[0].preview.includes('Bonjour'));
const loaded = await storage.loadDoc(id);
check('load doc', loaded.markdown === '# Test\n\nBonjour');
await storage.trashDoc(id);
check('trash hides from default list', (await storage.listDocs(false)).length === 0);
check('trash included with flag', (await storage.listDocs(true))[0].deletedAt != null);
await storage.restoreDoc(id);
check('restore brings back', (await storage.listDocs(false)).length === 1);
await storage.setPinned(id, true);
check('pin true', (await storage.listDocs(false))[0].pinned === true);
await storage.setSetting('ui_theme', 'dark');
check('settings roundtrip', (await storage.getSetting('ui_theme', 'light')) === 'dark');
await storage.deleteDoc(id);
check('delete removes doc', (await storage.loadDoc(id)) === null);

if (failures > 0) {
  console.log('prototype: ' + failures + ' FAIL / ' + total);
  process.exitCode = 1;
} else {
  console.log('prototype: OK (' + total + ' controles)');
}
