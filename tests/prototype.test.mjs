// Auto-checks du socle prototype ScribeMD 8.
// Run: node tests/prototype.test.mjs
import {
  escapeHtml, renderInline, detectPrefixTransform, parseMarkdown,
  blocksToMarkdown, blocksToHtml, tocFromBlocks, countWords,
  parseImageMarkdown, formatImageMarkdown, parseTableMarkdown, formatTableMarkdown,
  slugifyHeading, headingAnchors
} from '../src/js/markdown.js';
import { computeStatistics, normalizeMarkdownToText, tokenizeWords, splitSentences, countWordOccurrences } from '../src/js/stats.js';
import { diffTexts, tokenizeDiff } from '../src/js/diff.js';
import { buildZip, readZip, crc32, dataUrlToBytes } from '../src/js/zip.js';
import {
  SHORTCUT_DEFS, DEFAULT_SHORTCUTS, comboFromKeyEvent, normalizeShortcutCombo,
  formatShortcutCombo, mergeShortcuts, findShortcutConflict, actionForCombo
} from '../src/js/shortcuts.js';
import {
  normalizeServerUrl, normalizeWorkspace, hashWorkspace, hashDoc, mergeWorkspaces, createCloudClient
} from '../src/js/cloud.js';
import {
  parseInlineRuns, markdownToHtml, markdownToRtf, markdownToLatex, markdownToDocx,
  markdownToOdt, markdownToPdf, markdownToEpub, docxToMarkdown, odtToMarkdown,
  rtfToMarkdown, htmlToMarkdown, epubToMarkdown, texToMarkdown, importDocument
} from '../src/js/convert.js';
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
check('inline line break', renderInline('ligne 1\nligne 2') === 'ligne 1<br>ligne 2');
const multilineBlocks = parseMarkdown('Ligne 1\nLigne 2\n\nParagraphe 2');
check('markdown multiline paragraph merged', multilineBlocks.length === 2 && multilineBlocks[0].type === 'p' && multilineBlocks[0].text === 'Ligne 1\nLigne 2');
check('markdown multiline serialized', blocksToMarkdown([{ type: 'p', text: 'Ligne 1\nLigne 2' }]) === 'Ligne 1\nLigne 2');
check('markdown multiline html br', blocksToHtml([{ type: 'p', text: 'Ligne 1\nLigne 2' }]).includes('Ligne 1<br>Ligne 2'));
check('inline underscore bold', renderInline('__gras__') === '<strong>gras</strong>');
check('inline underscore italic', renderInline('_italique_') === '<em>italique</em>');
check('inline strike', renderInline('~~barré~~') === '<s>barré</s>');
check('inline doc link', renderInline('[Suite](doc:doc_123)') === '<a href="doc:doc_123" data-doc-id="doc_123" class="md-doc-link">Suite</a>');
const fileLinkHtml = renderInline('[Dossier PDF](file:file_abc)');
check('inline file link', fileLinkHtml.includes('data-file-id="file_abc"') && fileLinkHtml.includes('class="md-file-link"') && fileLinkHtml.includes('href="file:file_abc"'));
check('inline doc link anchor', renderInline('[Suite](doc:doc_123#mon-titre)').includes('href="doc:doc_123#mon-titre"') && renderInline('[Suite](doc:doc_123#mon-titre)').includes('data-doc-anchor="mon-titre"'));
check('inline mailto link', renderInline('[Écrire](mailto:test@example.fr)').includes('href="mailto:test@example.fr"'));
check('inline internal image', renderInline('![Photo](img:img_1)').includes('data-image-id="img_1"') && renderInline('![Photo](img:img_1)').includes('alt="Photo"'));
check('inline external image', renderInline('![Photo](https://example.fr/a.png)').includes('src="https://example.fr/a.png"'));

// --- Images et tableaux -------------------------------------------
check('image markdown format', formatImageMarkdown('Mon été', 'img:img_1', 'lg', 'left') === '![Mon été](img:img_1){size=lg align=left}');
const imgParsed = parseImageMarkdown('![Paysage](img:img_42){size=sm align=right}');
check('image markdown parse', imgParsed && imgParsed.alt === 'Paysage' && imgParsed.src === 'img:img_42' && imgParsed.size === 'sm' && imgParsed.align === 'right' && imgParsed.color === 'color');
check('image markdown color', formatImageMarkdown('Photo', 'img:img_1', 'md', 'center', 'bw') === '![Photo](img:img_1){color=bw}' && parseImageMarkdown('![Photo](img:img_1){color=bw}').color === 'bw');
check('image html color class', blocksToHtml([{ type: 'image', text: '![Photo](img:img_1){size=lg color=bw}' }]).includes('color-bw') && blocksToHtml([{ type: 'image', text: '![Photo](img:img_1){size=lg color=bw}' }]).includes('data-color="bw"'));
check('heading slug accents', slugifyHeading('Été à Paris !') === 'ete-a-paris');
const headingList = parseMarkdown('# Titre\n\n## Sous-titre\n\n## Sous-titre');
const headingInfos = headingAnchors(headingList);
check('heading anchors unique', headingInfos.length === 3 && headingInfos[1].anchor === 'sous-titre' && headingInfos[2].anchor === 'sous-titre-2');
check('heading html anchor attr', blocksToHtml(headingList).includes('data-anchor="titre"') && blocksToHtml(headingList).includes('data-anchor="sous-titre-2"'));
const imgBlocks = parseMarkdown('![Paysage](img:img_42){size=sm align=right}');
check('parse image block', imgBlocks.length === 1 && imgBlocks[0].type === 'image' && imgBlocks[0].src === 'img:img_42');
check('image roundtrip', blocksToMarkdown(imgBlocks) === '![Paysage](img:img_42){size=sm align=right}');
const imgHtml = blocksToHtml(imgBlocks);
check('image html', imgHtml.includes('data-type="image"') && imgHtml.includes('contenteditable="false"') && imgHtml.includes('data-size="sm"') && imgHtml.includes('data-align="right"') && imgHtml.includes('data-image-id="img_42"') && !imgHtml.includes('image-toolbar'));
check('image html caption', imgHtml.includes('has-caption') && imgHtml.includes('figcaption contenteditable="true"') && imgHtml.includes('>Paysage</figcaption>'));
check('image html without alt hides caption', !blocksToHtml([{ type: 'image', text: '![](img:img_2)' }]).includes('has-caption'));
check('image reading no editing', !blocksToHtml(imgBlocks, { reading: true }).includes('contenteditable="true"'));
const tableMd = '| Nom | Valeur |\n| :--- | ---: |\n| A | 1 |\n| B | 2 |';
const parsedTable = parseTableMarkdown(tableMd);
check('table parse', parsedTable && parsedTable.rows.length === 3 && parsedTable.rows[0][1] === 'Valeur' && parsedTable.rows[2][0] === 'B' && parsedTable.aligns[0] === 'left' && parsedTable.aligns[1] === 'right');
check('table format', formatTableMarkdown([['Nom', 'Valeur'], ['A', '1']], ['left', 'right']) === '| Nom | Valeur |\n| --- | ---: |\n| A | 1 |');
const tableBlocks = parseMarkdown('# T\n\n' + tableMd + '\n\nAprès');
check('parse table block', tableBlocks.length === 3 && tableBlocks[1].type === 'table');
check('table roundtrip', blocksToMarkdown(tableBlocks) === '# T\n\n' + tableMd + '\n\nAprès');
const tableHtml = blocksToHtml([tableBlocks[1]]);
check('table html', tableHtml.includes('data-type="table"') && tableHtml.includes('contenteditable="true"') && tableHtml.includes('data-table-action="add-row"') && tableHtml.includes('<td contenteditable="true" data-col="0">A</td>'));
const tableReading = blocksToHtml([tableBlocks[1]], { reading: true });
check('table html reading', !tableReading.includes('data-table-action') && !tableReading.includes('contenteditable'));
check('table escaped pipe', parseTableMarkdown('| Col |\n| --- |\n| a \\| b |').rows[1][0] === 'a | b');
check('stats strips table syntax', !normalizeMarkdownToText(tableMd).includes('|') && !normalizeMarkdownToText(tableMd).includes('---') && normalizeMarkdownToText(tableMd).includes('Valeur'));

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

// --- Diff de textes (historique) ----------------------------------
check('diff tokenizes newlines', tokenizeDiff('a\nb').length === 3 && tokenizeDiff('a\nb').includes('\n'));
const diffSame = diffTexts('Le chat dort.', 'Le chat dort.');
check('diff identical', diffSame.length === 1 && diffSame[0].type === 'equal');
const diffAdd = diffTexts('Le chat dort.', 'Le chat noir dort.');
check('diff addition', diffAdd.some(o => o.type === 'add' && o.text.trim() === 'noir') && diffAdd.some(o => o.type === 'equal'));
const diffDel = diffTexts('Le chat noir dort.', 'Le chat dort.');
check('diff suppression', diffDel.some(o => o.type === 'del' && o.text.trim() === 'noir') && !diffDel.some(o => o.type === 'add' && o.text.trim() === 'noir'));
const diffReplace = diffTexts('Le chat noir.', 'Le chien blanc.');
check('diff remplacement', diffReplace.some(o => o.type === 'del' && o.text.trim() === 'chat') && diffReplace.some(o => o.type === 'add' && o.text.trim() === 'chien') && diffReplace.some(o => o.type === 'del' && o.text.trim().startsWith('noir')));
const diffJoin = diffTexts('un deux trois', 'un trois').filter(o => o.type !== 'del').map(o => o.text).join('');
check('diff preserves new text', diffJoin === 'un trois');

// --- ZIP (export de dossier) --------------------------------------
check('zip crc32 reference', crc32(new TextEncoder().encode('123456789')) === 0xCBF43926);
const zipBytes = buildZip([{ name: 'dossier.md', data: '# Titre\n\nTexte' }, { name: 'images/photo.png', data: new Uint8Array([137, 80, 78, 71]) }]);
check('zip local signature', zipBytes[0] === 0x50 && zipBytes[1] === 0x4B && zipBytes[2] === 0x03 && zipBytes[3] === 0x04);
check('zip not empty', zipBytes.length > 120);
const zipLatin = Buffer.from(zipBytes).toString('latin1');
check('zip contains names', zipLatin.includes('dossier.md') && zipLatin.includes('images/photo.png'));
check('zip end directory', zipLatin.includes('PK\x05\x06'));
const pngBytes = dataUrlToBytes('data:image/png;base64,aGVsbG8=');
check('data url to bytes', new TextDecoder().decode(pngBytes) === 'hello');

// --- Conversions import/export ------------------------------------
const convMd = '## Sous-titre\n\nUn **gras** et *italique* avec [lien](https://example.org).\n\n- item 1\n- item 2\n\n1. un\n2. deux\n\n> Citation\n\n| A | B |\n|---|---|\n| 1 | 2 |\n\n---\n';
const convTitle = 'Mon titre éàç';
const inlineRuns = parseInlineRuns('Un **gras** et *italique* avec `code`');
check('runs detect bold', inlineRuns.some(r => r.text === 'gras' && r.bold));
check('runs detect italic', inlineRuns.some(r => r.text === 'italique' && r.italic));
check('runs detect code', inlineRuns.some(r => r.text === 'code' && r.code));

const convHtml = markdownToHtml(convTitle, convMd);
check('html doctype', convHtml.startsWith('<!DOCTYPE html>'));
check('html strong', convHtml.includes('<strong>gras</strong>'));
check('html table', convHtml.includes('<table><thead><tr><th>A</th><th>B</th>'));
check('html title', convHtml.includes('<title>Mon titre éàç</title>'));

const convRtf = markdownToRtf(convTitle, convMd);
check('rtf header', convRtf.startsWith('{\\rtf1\\ansi'));
check('rtf accent unicode', convRtf.includes('\\u233?'));
check('rtf import keeps text', rtfToMarkdown(convRtf).includes('Un gras et italique'));

const convTex = markdownToLatex(convTitle, convMd);
check('tex documentclass', convTex.includes('\\documentclass[11pt,a4paper]{article}'));
check('tex subsection', convTex.includes('\\subsection{Sous-titre}'));
check('tex bold and link', convTex.includes('\\textbf{gras}') && convTex.includes('\\href{https://example.org}'));
check('tex tabular', convTex.includes('\\begin{tabular}{ll}'));
check('tex import heading', texToMarkdown(convTex).includes('## Sous-titre'));

const convDocx = markdownToDocx(convTitle, convMd);
check('docx zip signature', convDocx[0] === 0x50 && convDocx[1] === 0x4B);
const docxEntries = await readZip(convDocx);
check('docx parts present', docxEntries.has('word/document.xml') && docxEntries.has('word/styles.xml') && docxEntries.has('[Content_Types].xml'));
check('docx xml wellformed-ish', new TextDecoder().decode(docxEntries.get('word/document.xml')).includes('<w:hyperlink'));
const docxBack = await docxToMarkdown(convDocx);
check('docx roundtrip title', docxBack.startsWith('# Mon titre éàç'));
check('docx roundtrip bold', docxBack.includes('**gras**') && docxBack.includes('*italique*'));
check('docx roundtrip table', docxBack.includes('| A | B |') && docxBack.includes('| 1 | 2 |'));
check('docx roundtrip list', docxBack.includes('- item 1') && docxBack.includes('1. un'));

const convOdt = markdownToOdt(convTitle, convMd);
const odtEntries = await readZip(convOdt);
check('odt mimetype first', Array.from(odtEntries.keys())[0] === 'mimetype' && new TextDecoder().decode(odtEntries.get('mimetype')) === 'application/vnd.oasis.opendocument.text');
check('odt content part', odtEntries.has('content.xml') && new TextDecoder().decode(odtEntries.get('content.xml')).includes('<text:h'));
const odtBack = await odtToMarkdown(convOdt);
check('odt roundtrip heading', odtBack.includes('# Mon titre éàç') && odtBack.includes('## Sous-titre'));
check('odt roundtrip inline', odtBack.includes('**gras**') && odtBack.includes('[lien](https://example.org)'));
check('odt roundtrip lists', odtBack.includes('- item 1\n- item 2') && odtBack.includes('1. un\n2. deux'));
check('odt roundtrip table', odtBack.includes('| A | B |') && odtBack.includes('| 1 | 2 |'));

const convEpub = markdownToEpub(convTitle, convMd);
const epubEntries = await readZip(convEpub);
check('epub mimetype first', Array.from(epubEntries.keys())[0] === 'mimetype' && new TextDecoder().decode(epubEntries.get('mimetype')) === 'application/epub+zip');
check('epub opf present', epubEntries.has('OEBPS/content.opf') && epubEntries.has('OEBPS/nav.xhtml') && epubEntries.has('OEBPS/chapter.xhtml'));
const epubBack = await epubToMarkdown(convEpub);
check('epub roundtrip title', epubBack.includes('# Mon titre éàç'));
check('epub roundtrip table', epubBack.includes('| A | B |'));

const convPdf = markdownToPdf(convTitle, convMd);
const pdfHead = new TextDecoder('latin1').decode(convPdf.subarray(0, 8));
const pdfTail = new TextDecoder('latin1').decode(convPdf.subarray(convPdf.length - 7));
check('pdf header', pdfHead.startsWith('%PDF-1.4'));
check('pdf footer', pdfTail.trim().endsWith('%%EOF'));
check('pdf content stream', new TextDecoder('latin1').decode(convPdf).includes('Tj') && new TextDecoder('latin1').decode(convPdf).includes('/Type /Page'));

check('html import heading and bold', htmlToMarkdown('<html><head><title>T</title></head><body><h1>Un</h1><p><strong>Deux</strong> <a href="https://x.test">lien</a></p></body></html>').includes('# Un') && htmlToMarkdown('<strong>Deux</strong>').includes('**Deux**'));
const impDocx = await importDocument('mon-fichier.docx', convDocx);
check('importDocument docx title', impDocx.title === 'Mon titre éàç' && impDocx.markdown.includes('## Sous-titre'));
const impMd = await importDocument('brouillon.md', '# Titre du fichier\n\nCorps du texte');
check('importDocument md strips title', impMd.title === 'Titre du fichier' && impMd.markdown === 'Corps du texte');
const impFallback = await importDocument('sans-titre.txt', 'Juste un paragraphe');
check('importDocument fallback title', impFallback.title === 'sans-titre' && impFallback.markdown === 'Juste un paragraphe');
let pdfRejected = false;
try { await importDocument('doc.pdf', new Uint8Array([1, 2, 3])); } catch (e) { pdfRejected = /PDF/.test(e.message); }
check('import pdf gives clear error', pdfRejected);

// --- Raccourcis clavier editables ---------------------------------
const comboCtrlShiftM = comboFromKeyEvent({ key: 'M', ctrlKey: true, shiftKey: true });
check('shortcut combo event', comboCtrlShiftM === 'Ctrl+Shift+M');
check('shortcut combo comma', comboFromKeyEvent({ key: ',', ctrlKey: true }) === 'Ctrl+,');
check('shortcut combo function key', comboFromKeyEvent({ key: 'F11' }) === 'F11');
check('shortcut ignores modifier alone', comboFromKeyEvent({ key: 'Control', ctrlKey: true }) === '');
check('shortcut normalize order', normalizeShortcutCombo('shift+ctrl+d') === 'Ctrl+Shift+D');
check('shortcut format French', formatShortcutCombo('Ctrl+Shift+M') === 'Ctrl+Maj+M');
check('shortcut defaults complete', SHORTCUT_DEFS.length === Object.keys(DEFAULT_SHORTCUTS).length && DEFAULT_SHORTCUTS.export === 'Ctrl+E');
const mergedShortcuts = mergeShortcuts({ export: 'alt+e', inconnu: 'Ctrl+Q' });
check('shortcut merge stored', mergedShortcuts.export === 'Alt+E' && mergedShortcuts.save === 'Ctrl+S' && !Object.prototype.hasOwnProperty.call(mergedShortcuts, 'inconnu'));
const customShortcuts = mergeShortcuts({ export: 'Alt+E' });
check('shortcut lookup action', actionForCombo(customShortcuts, 'alt+e') === 'export' && actionForCombo(customShortcuts, 'Ctrl+E') === '');
check('shortcut conflict detected', findShortcutConflict(customShortcuts, 'Ctrl+S', 'export')?.id === 'save');
check('shortcut no self conflict', findShortcutConflict(customShortcuts, 'Alt+E', 'export') === null);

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

// --- Synchronisation cloud (fusion a trois points + client) -------
check('cloud url normalize', normalizeServerUrl('exemple.fr/md8/') === 'https://exemple.fr/md8' && normalizeServerUrl('http://localhost:8000/') === 'http://localhost:8000');
const syncDoc = (id, title, md, extra) => Object.assign({ id, title, markdown: md, createdAt: 100, updatedAt: 100, deletedAt: null, pinned: false, folder: '' }, extra || {});
const baseDocA = syncDoc('doc_a', 'A', 'base');
const baseWs = normalizeWorkspace({ docs: [baseDocA] });
const baseHashes = await hashWorkspace(baseWs);
const localA = syncDoc('doc_a', 'A', 'modifie local', { updatedAt: 200 });
const remoteA = syncDoc('doc_a', 'A', 'modifie distant', { updatedAt: 300 });
const resLocalOnly = await mergeWorkspaces({ docs: [localA] }, { docs: [baseDocA] }, baseHashes, { now: 1000, makeId: () => 'doc_copy_1' });
check('cloud merge local change kept', resLocalOnly.merged.docs.length === 1 && resLocalOnly.merged.docs[0].markdown === 'modifie local' && resLocalOnly.conflicts.length === 0);
const resRemoteOnly = await mergeWorkspaces({ docs: [baseDocA] }, { docs: [remoteA] }, baseHashes, { now: 1000, makeId: () => 'doc_copy_1' });
check('cloud merge remote change applied', resRemoteOnly.merged.docs.length === 1 && resRemoteOnly.merged.docs[0].markdown === 'modifie distant');
const resConflict = await mergeWorkspaces({ docs: [localA] }, { docs: [remoteA] }, baseHashes, { now: 1700000000000 });
check('cloud merge conflict keeps remote + local history', resConflict.merged.docs.length === 1 && resConflict.merged.docs[0].id === 'doc_a' && resConflict.merged.docs[0].markdown === 'modifie distant');
check('cloud merge conflict history entry', resConflict.conflicts.length === 1 && resConflict.conflicts[0].action === 'history' && resConflict.conflicts[0].historyMarkdown === 'modifie local' && resConflict.conflicts[0].historyLabel.includes('Version locale'));
check('cloud merge conflict reported', resConflict.stats.docsConflicts === 1);
const resDeletedRemote = await mergeWorkspaces({ docs: [baseDocA] }, { docs: [] }, baseHashes, { now: 1000 });
check('cloud merge remote deletion applied', resDeletedRemote.merged.docs.length === 0);
const resDeletedLocal = await mergeWorkspaces({ docs: [] }, { docs: [baseDocA] }, baseHashes, { now: 1000 });
check('cloud merge local deletion applied', resDeletedLocal.merged.docs.length === 0);
const folderLocal = syncDoc('doc_a', 'A', 'base', { folder: 'Roman' });
const resFolder = await mergeWorkspaces({ docs: [folderLocal], customFolders: ['Essais'] }, { docs: [baseDocA], customFolders: ['Voyage'] }, baseHashes, { now: 1000 });
check('cloud merge folder change and folder union', resFolder.merged.docs[0].folder === 'Roman' && resFolder.merged.customFolders.includes('Roman') && resFolder.merged.customFolders.includes('Essais') && resFolder.merged.customFolders.includes('Voyage'));
const hashDiffFolder = await hashDoc(folderLocal) !== await hashDoc(baseDocA);
check('cloud hash includes folder', hashDiffFolder);
const baseImg = { id: 'img_1', name: 'P.png', mime: 'image/png', size: 4, width: 1, height: 1, createdAt: 1, folder: '', data: 'data:image/png;base64,AAAA' };
const baseImgHashes = await hashWorkspace({ images: [baseImg] });
const localImg = Object.assign({}, baseImg, { name: 'P_local.png' });
const remoteImgEdited = Object.assign({}, baseImg, { name: 'P_remote.png' });
const resImgLocal = await mergeWorkspaces({ images: [localImg] }, { images: [baseImg] }, baseImgHashes, { now: 1000 });
check('cloud merge image local change kept', resImgLocal.merged.images.length === 1 && resImgLocal.merged.images[0].name === 'P_local.png');
const resImgRemote = await mergeWorkspaces({ images: [baseImg] }, { images: [remoteImgEdited] }, baseImgHashes, { now: 1000 });
check('cloud merge image remote change applied', resImgRemote.merged.images.length === 1 && resImgRemote.merged.images[0].name === 'P_remote.png');
const resImgDelete = await mergeWorkspaces({ images: [] }, { images: [baseImg] }, baseImgHashes, { now: 1000 });
check('cloud merge image local deletion applied', resImgDelete.merged.images.length === 0);

// Client HTTP mocke
const calls = [];
const mockFetch = async (url, options) => {
  calls.push({ url, method: options && options.method, headers: options && options.headers, body: options && options.body ? JSON.parse(options.body) : null });
  if (url.endsWith('/health.php')) return new Response(JSON.stringify({ ok: true, server: 'PI', version: '8' }), { status: 200 });
  if (url.includes('/auth.php')) return new Response(JSON.stringify({ token: 'jeton_test', user: { email: 'a@b.fr' } }), { status: 200 });
  if (url.includes('/sync.php?action=pull')) return new Response(JSON.stringify({ revision: 5, data: { docs: [baseDocA] } }), { status: 200 });
  if (url.includes('/sync.php?action=push')) return new Response(JSON.stringify({ revision: 6 }), { status: 200 });
  return new Response('{}', { status: 404 });
};
const mockClient = createCloudClient({ url: 'https://cloud.test/md8/', token: 'jeton_test', deviceId: 'dev_1' }, mockFetch);
const healthRes = await mockClient.health();
check('cloud client health', healthRes.server === 'PI' && calls[0].url === 'https://cloud.test/md8/health.php');
const loginRes = await mockClient.login('a@b.fr', 'secret');
check('cloud client login', loginRes.token === 'jeton_test' && calls[1].url.includes('auth.php?action=login') && calls[1].body.email === 'a@b.fr');
const pulled = await mockClient.pull('dev_1');
check('cloud client pull', pulled.revision === 5 && pulled.data.docs.length === 1 && calls[2].headers.Authorization === 'Bearer jeton_test');
const pushed = await mockClient.push('dev_1', 5, pulled.data);
check('cloud client push', pushed.revision === 6 && calls[3].body.baseRevision === 5);

// syncOnce avec conflit de revision (409) puis reprise
let serverRev = 1;
let serverData = { docs: [syncDoc('doc_remote', 'Distant', 'v1')] };
let pushCount = 0;
const conflictFetch = async (url, options) => {
  const body = options && options.body ? JSON.parse(options.body) : {};
  if (url.endsWith('/health.php')) return new Response(JSON.stringify({ ok: true }), { status: 200 });
  if (url.includes('action=pull')) return new Response(JSON.stringify({ revision: serverRev, data: serverData }), { status: 200 });
  if (url.includes('action=push')) {
    pushCount += 1;
    if (pushCount === 1) {
      serverRev = 2;
      serverData = { docs: [syncDoc('doc_remote', 'Distant', 'v2'), syncDoc('doc_other', 'Autre', 'texte')], customFolders: ['Dossier'] };
      return new Response(JSON.stringify({ error: 'conflict', revision: 2, data: serverData }), { status: 409 });
    }
    if (body.baseRevision !== serverRev) return new Response(JSON.stringify({ error: 'conflict', revision: serverRev, data: serverData }), { status: 409 });
    serverRev += 1;
    serverData = body.data;
    return new Response(JSON.stringify({ revision: serverRev }), { status: 200 });
  }
  return new Response('{}', { status: 404 });
};
const conflictClient = createCloudClient({ url: 'https://cloud.test/md8', token: 't', deviceId: 'dev_2' }, conflictFetch);
const syncRes = await conflictClient.syncOnce({ docs: [syncDoc('doc_local', 'Local', 'mon texte')] }, { docs: {}, images: {}, files: {} }, { now: 1000 });
check('cloud sync retries after 409', syncRes.attempts === 2 && syncRes.revision === 3);
check('cloud sync merged local and remote', syncRes.merged.docs.some(d => d.id === 'doc_local') && syncRes.merged.docs.some(d => d.id === 'doc_remote' && d.markdown === 'v2') && syncRes.merged.docs.some(d => d.id === 'doc_other'));
check('cloud sync baseline hashes', syncRes.baseline.docs.doc_local && syncRes.baseline.docs.doc_remote && syncRes.baseline.docs.doc_other);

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
const imgMeta = await storage.saveImage({ id: 'img_test_1', name: 'Photo.png', mime: 'image/png', size: 120, width: 10, height: 8, createdAt: 1234, data: 'data:image/png;base64,AAAA' });
check('image save', imgMeta.id === 'img_test_1' && imgMeta.name === 'Photo.png');
check('image list', (await storage.listImages()).some(i => i.id === 'img_test_1'));
check('image get data', (await storage.getImage('img_test_1')).data.startsWith('data:image/png'));
await storage.updateImageMeta('img_test_1', { name: 'Renommee.png' });
check('image rename', (await storage.getImage('img_test_1')).name === 'Renommee.png');
await storage.deleteImage('img_test_1');
check('image delete', (await storage.listImages()).length === 0 && (await storage.getImage('img_test_1')) === null);
const imgFolderMeta = await storage.saveImage({ id: 'img_folder_1', name: 'Carte.png', mime: 'image/png', size: 50, width: 8, height: 8, createdAt: 2000, folder: 'Voyage/Italie', data: 'data:image/png;base64,AAAA' });
check('image folder saved', imgFolderMeta.folder === 'Voyage/Italie' && (await storage.getImage('img_folder_1')).folder === 'Voyage/Italie');
const movedImage = await storage.updateImageMeta('img_folder_1', { folder: 'Voyage' });
check('image folder moved', movedImage.folder === 'Voyage');
await storage.deleteImage('img_folder_1');
const fileMeta = await storage.saveAttachment({ id: 'file_test_1', name: 'Guide.pdf', mime: 'application/pdf', size: 42, createdAt: 3000, folder: 'Guides', data: 'data:application/pdf;base64,aGVsbG8=' });
check('attachment save meta', fileMeta.id === 'file_test_1' && fileMeta.folder === 'Guides');
check('attachment list', (await storage.listAttachments()).some(f => f.id === 'file_test_1' && f.name === 'Guide.pdf'));
check('attachment get data', (await storage.getAttachment('file_test_1')).data === 'data:application/pdf;base64,aGVsbG8=');
const renamedFile = await storage.updateAttachmentMeta('file_test_1', { name: 'Manuel.pdf', folder: '' });
check('attachment rename and move', renamedFile.name === 'Manuel.pdf' && renamedFile.folder === '');
await storage.deleteAttachment('file_test_1');
check('attachment delete', (await storage.listAttachments()).length === 0 && (await storage.getAttachment('file_test_1')) === null);
const fontMeta = await storage.saveFont({ id: 'font_test_1', name: 'MaPolice', fileName: 'MaPolice.ttf', mime: 'font/ttf', size: 12, createdAt: 4000, cssFamily: 'ScribeFont_font_test_1', data: 'data:font/ttf;base64,AAAA' });
check('font save meta', fontMeta.id === 'font_test_1' && fontMeta.cssFamily === 'ScribeFont_font_test_1');
check('font list', (await storage.listFonts()).some(f => f.id === 'font_test_1' && f.name === 'MaPolice'));
check('font get data', (await storage.getFont('font_test_1')).data === 'data:font/ttf;base64,AAAA');
await storage.deleteFont('font_test_1');
check('font delete', (await storage.listFonts()).length === 0 && (await storage.getFont('font_test_1')) === null);
await storage.deleteDoc(id);
check('delete removes doc', (await storage.loadDoc(id)) === null);

if (failures > 0) {
  console.log('prototype: ' + failures + ' FAIL / ' + total);
  process.exitCode = 1;
} else {
  console.log('prototype: OK (' + total + ' controles)');
}
