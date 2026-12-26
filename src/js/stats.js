// ScribeMD 8 - statistiques de texte (fonctions pures, inspirees de la 7.17).

const FRENCH_STOPWORDS = new Set([
  'a', 'à', 'ai', 'aie', 'aient', 'ait', 'as', 'au', 'aux',
  'ce', 'ces', 'cet', 'cette', 'ceci', 'cela', 'celui', 'celle', 'ceux', 'celles',
  'c', 'ca', 'ça',
  'dans', 'de', 'des', 'du', 'd',
  'elle', 'elles', 'en', 'est', 'et', 'eu', 'eux',
  'il', 'ils', 'je', 'j',
  'la', 'le', 'les', 'leur', 'leurs',
  'lui', 'l',
  'mais', 'me', 'mes', 'moi', 'mon', 'm',
  'ne', 'ni', 'nos', 'notre', 'nous',
  'on', 'ont', 'ou', 'où',
  'par', 'pas', 'pour',
  'qu', 'que', 'quel', 'quelle', 'quelles', 'quels', 'qui',
  's', 'sa', 'sans', 'se', 'ses', 'si', 'son', 'sont', 'sous', 'sur',
  'ta', 'te', 'tes', 'toi', 'ton', 'tu', 't',
  'un', 'une',
  'vos', 'votre', 'vous',
  'y',
  'avec', 'chez', 'comme', 'contre', 'depuis', 'devant', 'entre', 'jusqu', 'jusque',
  'malgre', 'malgré', 'parmi', 'pendant', 'selon', 'vers',
  'afin', 'ainsi', 'alors', 'apres', 'après', 'aussi', 'car', 'donc', 'lorsque', 'lorsqu',
  'or', 'puis', 'puisque', 'puisqu', 'ne', 'plus', 'tres', 'très', 'tout', 'tous', 'toute', 'toutes',
  'dans', 'dont', 'ici', 'non', 'oui', 'lors', 'alors', 'encore', 'deja', 'déjà', 'aussi'
]);

export function normalizeMarkdownToText(markdown) {
  const md = String(markdown == null ? '' : markdown);
  if (!md.trim()) return '';
  return md
    .replace(/```[\s\S]*?```/g, function (block) { return block.replace(/```/g, ' '); })
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[([^\]]*)\]\(([^)]+)\)/g, '$1')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1')
    .replace(/^\s*\|?(?:\s*:?-{3,}:?\s*\|)+\s*:?-{3,}:?\s*\|?\s*$/gm, '')
    .replace(/\\\|/g, '\u0001')
    .replace(/\|/g, ' ')
    .replace(/\u0001/g, '|')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/^\s{0,3}>\s?/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/^\s*\d+[.)]\s+/gm, '')
    .replace(/\*\*|__|~~|\*|_/g, '')
    .replace(/\u200b/g, '')
    .replace(/\r/g, '')
    .replace(/\n{2,}/g, '. ')
    .replace(/\n/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function tokenizeWords(text) {
  const matches = String(text || '').match(/[A-Za-zÀ-ÖØ-öø-ÿŒœ0-9]+(?:['’\-][A-Za-zÀ-ÖØ-öø-ÿŒœ0-9]+)*/g);
  return matches || [];
}

export function splitSentences(text) {
  const normalized = String(text || '').replace(/\s+/g, ' ').trim();
  if (!normalized) return [];
  const segments = normalized.match(/[^.!?]+[.!?]?/g) || [];
  return segments.map(function (s) { return s.trim(); }).filter(function (s) { return /[A-Za-zÀ-ÖØ-öø-ÿŒœ0-9]/.test(s); });
}

export function shouldIgnoreInRepetitions(word) {
  const token = String(word || '').toLocaleLowerCase('fr-FR').trim();
  if (!token) return true;
  return FRENCH_STOPWORDS.has(token);
}

function formatDecimal(value) {
  if (!Number.isFinite(value)) return '0';
  return value.toLocaleString('fr-FR', { maximumFractionDigits: 2, minimumFractionDigits: 0 });
}

export { formatDecimal };

export function computeStatistics(markdown, options) {
  const opts = options || {};
  const excludeStopwords = opts.excludeStopwords !== false;
  const plainText = normalizeMarkdownToText(markdown);
  const words = tokenizeWords(plainText);
  const sentenceTexts = splitSentences(plainText);
  const sentenceLengths = sentenceTexts.map(function (sentence) { return tokenizeWords(sentence).length; });
  const totalWords = words.length;
  const totalSentences = sentenceTexts.length;

  let shortestSentence = null;
  let longestSentence = null;
  sentenceTexts.forEach(function (sentence, index) {
    const length = sentenceLengths[index] || 0;
    if (!shortestSentence || length < shortestSentence.length) shortestSentence = { text: sentence, length: length };
    if (!longestSentence || length > longestSentence.length) longestSentence = { text: sentence, length: length };
  });

  const frequencyMap = new Map();
  words.forEach(function (rawWord) {
    const lower = rawWord.toLocaleLowerCase('fr-FR');
    frequencyMap.set(lower, (frequencyMap.get(lower) || 0) + 1);
  });

  const repeatedWords = Array.from(frequencyMap.entries())
    .filter(function (entry) {
      if (entry[1] <= 1) return false;
      if (!excludeStopwords) return true;
      return !shouldIgnoreInRepetitions(entry[0]);
    })
    .sort(function (left, right) {
      if (right[1] !== left[1]) return right[1] - left[1];
      return left[0].localeCompare(right[0], 'fr');
    });

  const averageSentenceLength = totalSentences > 0
    ? sentenceLengths.reduce(function (sum, len) { return sum + len; }, 0) / totalSentences
    : 0;

  const longestSentences = sentenceTexts
    .map(function (text, index) { return { text: text, length: sentenceLengths[index] || 0 }; })
    .sort(function (left, right) {
      if (right.length !== left.length) return right.length - left.length;
      return left.text.localeCompare(right.text, 'fr');
    })
    .slice(0, 8);

  const uniqueWords = frequencyMap.size;
  const lexicalDiversity = totalWords > 0 ? (uniqueWords / totalWords) * 100 : 0;

  return {
    excludeStopwords: excludeStopwords,
    plainText: plainText,
    totalWords: totalWords,
    totalSentences: totalSentences,
    totalCharactersNoSpaces: plainText.replace(/\s/g, '').length,
    totalCharactersWithSpaces: plainText.length,
    uniqueWords: uniqueWords,
    lexicalDiversity: lexicalDiversity,
    averageSentenceLength: averageSentenceLength,
    shortestSentence: shortestSentence,
    longestSentence: longestSentence,
    longestSentences: longestSentences,
    repeatedWords: repeatedWords,
    repetitionCount: repeatedWords.length,
    topRepeatedWords: repeatedWords.slice(0, 15),
    readingMinutes: Math.max(1, Math.round(totalWords / 200))
  };
}

export function countWordOccurrences(word, text) {
  const target = String(word == null ? '' : word).trim().toLocaleLowerCase('fr-FR');
  if (!target) return 0;
  const words = tokenizeWords(String(text || ''));
  let count = 0;
  for (let i = 0; i < words.length; i++) {
    if (words[i].toLocaleLowerCase('fr-FR') === target) count += 1;
  }
  return count;
}

export function escapeRegExp(value) {
  return String(value == null ? '' : value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
