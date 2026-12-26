// Auto-checks du socle prototype ScribeMD 8.
// Run: node tests/prototype.test.mjs
import {
  escapeHtml, renderInline, detectPrefixTransform, parseMarkdown,
  blocksToMarkdown, blocksToHtml, tocFromBlocks, countWords
} from '../src/js/markdown.js';
import { computeStatistics, normalizeMarkdownToText, tokenizeWords, splitSentences, countWordOccurrences } from '../src/js/stats.js';
import { predictCompletions, predictNextWords, currentWordContext, applyCase, isAgreeingCandidate, setDictionary, isDictionaryLoaded, getDictionarySize, isDictionaryWord } from '../src/js/prediction.js';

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
check('inline underscore bold', renderInline('__gras__') === '<strong>gras</strong>');
check('inline underscore italic', renderInline('_italique_') === '<em>italique</em>');
check('inline strike', renderInline('~~barré~~') === '<s>barré</s>');

// --- Transformations a la frappe ----------------------------------
check('prefix h1', JSON.stringify(detectPrefixTransform('# ')) === JSON.stringify({ type: 'h1', rest: '' }));
check('prefix h2', detectPrefixTransform('## Titre').type === 'h2' && detectPrefixTransform('## Titre').rest === 'Titre');
check('prefix h3', detectPrefixTransform('### Titre 3').type === 'h3');
check('prefix h4', detectPrefixTransform('#### Titre 4').type === 'h4' && detectPrefixTransform('#### ').type === 'h4');
check('prefix quote', detectPrefixTransform('> ').type === 'quote');
check('prefix list dash', detectPrefixTransform('- item').type === 'li');
check('prefix list star', detectPrefixTransform('* item').type === 'li');
check('prefix list plus', detectPrefixTransform('+ item').type === 'li');
check('prefix ordered list', detectPrefixTransform('1. item').type === 'oli');
check('prefix hr', detectPrefixTransform('---').type === 'hr');
check('prefix hr star', detectPrefixTransform('***').type === 'hr');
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

// --- Syntaxes etendues : H4, listes numerotees, separateurs --------
const extended = parseMarkdown('#### Petit titre\n\n1. premier\n2. second\n\n***\n\n* etoile\n+ plus');
check('extended types', extended.map(b => b.type).join(',') === 'h4,oli,oli,hr,li,li');
check('extended h4 text', extended[0].text === 'Petit titre');
check('extended toc level 4', tocFromBlocks(extended)[0].level === 4);
check('extended roundtrip', blocksToMarkdown(extended) === '#### Petit titre\n\n1. premier\n2. second\n\n---\n\n- etoile\n- plus');
check('extended html oli', blocksToHtml(extended).includes('data-type="oli"') && blocksToHtml(extended).includes('md-oli'));

// --- Statistiques et repetitions ---------------------------------
const statsMd = '# Titre\n\nLe chat voit le chat. Le chien voit le chat.\n\n> **gras** et [lien](https://example.org)';
const flat = normalizeMarkdownToText(statsMd);
check('stats strip markdown', flat.indexOf('#') === -1 && flat.indexOf('**') === -1 && flat.indexOf('https://') === -1 && flat.indexOf('gras') !== -1);
check('stats tokenize accents', tokenizeWords('Écrire, déjà l’été').length === 3);
check('stats sentences', splitSentences('Une phrase. Une autre ! Et une ?').length === 3);
const stats = computeStatistics(statsMd, { excludeStopwords: true });
check('stats total words', stats.totalWords === tokenizeWords(flat).length && stats.totalWords >= 14);
check('stats chat repeated 3', stats.repeatedWords.some(e => e[0] === 'chat' && e[1] === 3));
check('stats voit repeated 2', stats.repeatedWords.some(e => e[0] === 'voit' && e[1] === 2));
check('stats stopwords excluded', !stats.repeatedWords.some(e => e[0] === 'le'));
const statsAll = computeStatistics(statsMd, { excludeStopwords: false });
check('stats stopwords included', statsAll.repeatedWords.some(e => e[0] === 'le' && e[1] === 4));
check('stats unique/diversity', stats.uniqueWords > 0 && stats.uniqueWords <= stats.totalWords && stats.lexicalDiversity > 0 && stats.lexicalDiversity <= 100);
check('stats sentences count', stats.totalSentences >= 2 && stats.longestSentence && stats.shortestSentence);
check('stats chars', stats.totalCharactersWithSpaces >= stats.totalCharactersNoSpaces && stats.totalCharactersNoSpaces === flat.replace(/\s/g, '').length);
check('count word occurrences', countWordOccurrences('maison', 'La maison est une maison. Maison !') === 3 && countWordOccurrences('MAISON', 'maison') === 1);
check('count word occurrences absent', countWordOccurrences('absent', 'La maison') === 0 && countWordOccurrences('', 'La maison') === 0);
const emptyStats = computeStatistics('', { excludeStopwords: true });
check('stats empty', emptyStats.totalWords === 0 && emptyStats.totalSentences === 0 && emptyStats.topRepeatedWords.length === 0 && emptyStats.lexicalDiversity === 0);

// --- Prediction de mots -------------------------------------------
check('prediction context completion', currentWordContext('bonjour att').kind === 'completion' && currentWordContext('bonjour att').prefix === 'att');
check('prediction context next', currentWordContext('bonjour ').kind === 'next' && currentWordContext('bonjour ').previous === 'bonjour');
check('prediction context none', currentWordContext('').kind === 'none');
check('prediction empty without dictionary', !isDictionaryLoaded() && predictCompletions('att', 3).length === 0);
const dictMod = await import('../src/js/dictionary.js');
const dictWords = dictMod.DICTIONARY_TEXT.split('\n');
const frequentWords = dictMod.FREQUENT_TEXT.split('\n');
setDictionary(dictWords, frequentWords);
check('dictionary loaded', isDictionaryLoaded() && getDictionarySize() > 300000);
check('dictionary words present', dictWords.includes('attention') && dictWords.includes('écrire') && dictWords.includes('écrivent') && dictWords.includes('manges'));
check('frequency list loaded', frequentWords.length > 10000 && frequentWords.includes('manger') && frequentWords.includes('parlé') && frequentWords.includes('étudier'));
check('prediction min prefix', predictCompletions('a', 3).length === 0);
const comp = predictCompletions('att', 3);
check('prediction dictionary attention', comp.length > 0 && comp.length <= 3 && comp[0].toLowerCase() === 'attention');
check('prediction dictionary word', predictCompletions('écr', 3).some(w => w.toLowerCase() === 'écrire' || w.toLowerCase() === 'écriture'));
check('prediction conjugated verbs first', predictCompletions('mang', 3).map(w => w.toLowerCase()).join(',') === 'manger,mange,mangé');
check('prediction participles present', predictCompletions('parl', 3).map(w => w.toLowerCase()).join(',') === 'parler,parle,parlé');
check('prediction conjugations present', predictCompletions('écriv', 3).map(w => w.toLowerCase()).includes('écrivent'));
check('prediction case', predictCompletions('Att', 1)[0].startsWith('Att') && applyCase('ATT', 'attention') === 'ATTENTION');
check('prediction no learned words', predictCompletions('zzzz', 3).length === 0);
check('prediction doc dictionary word', predictCompletions('zor', 3, ['Zorglub'])[0] === 'zorglub');
check('prediction dictionary word check', isDictionaryWord('le') === true && isDictionaryWord('bonjou') === false && isDictionaryWord('') === false);
check('prediction next fallback', predictNextWords('le', 3).includes('monde'));
check('prediction next empty', predictNextWords('', 3).length === 0);
check('prediction agreement', isAgreeingCandidate('une', 'page') === true && isAgreeingCandidate('une', 'monde') === false && isAgreeingCandidate('le', 'monde') === true && isAgreeingCandidate('le', 'page') === false);
check('prediction next respects gender', !predictNextWords('une', 3).includes('monde') && predictNextWords('une', 3).includes('page'));
check('prediction next plural', predictNextWords('les', 3).length > 0 && predictNextWords('les', 3).every(w => ['mots', 'phrases', 'pages', 'outils', 'livres', 'gens'].includes(w.toLowerCase())));

// --- Synonymes -----------------------------------------------------
const synMod = await import('../src/js/synonyms.js');
const synData = JSON.parse(synMod.SYNONYMS_TEXT);
check('synonyms loaded', Object.keys(synData).length > 10000);
check('synonyms maison', String(synData.maison || '').includes('baraque') && String(synData.maison || '').includes('cabane'));
check('synonyms écrire', String(synData['écrire'] || '').includes('rédiger'));

// --- Lexique / dictionnaire hors ligne ----------------------------
const lexMod = await import('../src/js/lexique.js');
const lexData = JSON.parse(lexMod.LEXIQUE_TEXT);
check('lexique loaded', Object.keys(lexData).length >= 12000);
check('lexique définition maison', String(lexData.maison && lexData.maison.d || '').includes('Bâtiment servant de logis'));
check('lexique étymologie maison', String(lexData.maison && lexData.maison.e || '').includes('mansionem'));
check('lexique étymologie homme', String(lexData.homme && lexData.homme.e || '').includes('hominem'));
check('lexique famille maison', Array.isArray(lexData.maison && lexData.maison.f) && lexData.maison.f.includes('maisonnette'));
check('lexique mots proches maison', Array.isArray(lexData.maison && lexData.maison.p) && lexData.maison.p.includes('raison') && lexData.maison.p.includes('saison'));
check('lexique mots proches homme', Array.isArray(lexData.homme && lexData.homme.p) && lexData.homme.p.includes('comme') && lexData.homme.p.includes('pomme'));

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
