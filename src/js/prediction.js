// ScribeMD 8 - prediction de mots hors ligne (fonctions pures).
// Vocabulaire : mots fréquents français + vocabulaire du document + mots appris.

const COMMON_WORDS = [
  'de', 'la', 'le', 'et', 'les', 'des', 'en', 'un', 'du', 'une', 'que', 'est', 'pour', 'qui', 'dans', 'a',
  'par', 'sur', 'au', 'pas', 'plus', 'ne', 'se', 'ce', 'il', 'elle', 'on', 'nous', 'vous', 'ils', 'elles',
  'je', 'tu', 'me', 'te', 'lui', 'leur', 'leurs', 'mon', 'ma', 'mes', 'ton', 'ta', 'tes', 'son', 'sa', 'ses',
  'notre', 'nos', 'votre', 'vos', 'aux', 'avec', 'sans', 'sous', 'entre', 'vers', 'chez', 'comme', 'mais',
  'ou', 'où', 'donc', 'or', 'ni', 'car', 'si', 'quand', 'lorsque', 'parce', 'tout', 'tous', 'toute', 'toutes',
  'tres', 'très', 'bien', 'mal', 'peu', 'beaucoup', 'trop', 'assez', 'encore', 'deja', 'déjà', 'toujours',
  'jamais', 'souvent', 'parfois', 'ici', 'ailleurs', 'maintenant', 'aujourd', 'demain', 'hier', 'apres', 'après',
  'avant', 'pendant', 'depuis', 'encore', 'autre', 'autres', 'meme', 'même', 'chose', 'choses', 'mot', 'mots',
  'texte', 'livre', 'livres', 'page', 'pages', 'phrase', 'phrases', 'paragraphe', 'chapitre', 'histoire', 'recit',
  'récit', 'ecriture', 'écriture', 'ecrire', 'écrire', 'lecture', 'lire', 'relire', 'mot', 'verbe', 'langue',
  'style', 'voix', 'silence', 'calme', 'attention', 'attentif', 'attentive', 'attendre', 'atteindre', 'attitude',
  'atelier', 'outil', 'outils', 'document', 'documents', 'papier', 'encre', 'cahier', 'carnet', 'note', 'notes',
  'idee', 'idée', 'idees', 'idées', 'pensee', 'pensée', 'esprit', 'temps', 'moment', 'instant', 'jour', 'jours',
  'nuit', 'matin', 'soir', 'semaine', 'mois', 'annee', 'année', 'vie', 'monde', 'homme', 'femme', 'enfant',
  'gens', 'personne', 'chacun', 'quelqu', 'quelque', 'quelques', 'rien', 'tout', 'part', 'place', 'lieu',
  'endroit', 'chemin', 'cote', 'côté', 'côtés', 'milieu', 'centre', 'bord', 'fond', 'haut', 'bas', 'droite',
  'gauche', 'devant', 'derriere', 'derrière', 'dedans', 'dehors', 'loin', 'pres', 'près', 'autour', 'contre',
  'faire', 'fait', 'font', 'fais', 'dis', 'dit', 'dire', 'voir', 'voit', 'voient', 'savoir', 'sait', 'pouvoir',
  'peut', 'peuvent', 'vouloir', 'veut', 'veulent', 'devoir', 'doit', 'doivent', 'falloir', 'faut', 'prendre',
  'prend', 'donner', 'donne', 'trouver', 'trouve', 'penser', 'pense', 'croire', 'croit', 'sembler', 'semble',
  'devenir', 'devient', 'rester', 'reste', 'passer', 'passe', 'porter', 'porte', 'garder', 'garde', 'poser',
  'pose', 'tenir', 'tient', 'venir', 'vient', 'aller', 'va', 'vont', 'partir', 'part', 'arriver', 'arrive',
  'commencer', 'commence', 'continuer', 'continue', 'finir', 'finit', 'ouvrir', 'ouvre', 'fermer', 'ferme',
  'lire', 'lit', 'ecrire', 'écrit', 'corriger', 'corrige', 'relecteur', 'relecture', 'suggestion', 'suggestions',
  'proposition', 'propositions', 'correction', 'corrections', 'erreur', 'erreurs', 'faute', 'fautes', 'regle',
  'règle', 'regles', 'règles', 'sens', 'signe', 'signes', 'ligne', 'lignes', 'blanc', 'espace', 'espaces',
  'petit', 'petite', 'petits', 'petites', 'grand', 'grande', 'grands', 'grandes', 'bon', 'bonne', 'bons', 'bonnes',
  'beau', 'belle', 'beaux', 'belles', 'nouveau', 'nouvelle', 'vieux', 'vieille', 'jeune', 'premier', 'premiere',
  'première', 'dernier', 'derniere', 'dernière', 'seul', 'seule', 'seuls', 'seules', 'simple', 'simples', 'clair',
  'claire', 'calme', 'doux', 'douce', 'lent', 'lente', 'vite', 'vraiment', 'simple', 'facile', 'difficile',
  'possible', 'impossible', 'necessaire', 'nécessaire', 'important', 'importante', 'libre', 'libres', 'propre',
  'juste', 'exact', 'exacte', 'complet', 'complete', 'complète', 'local', 'locale', 'numerique', 'numérique',
  'francais', 'français', 'francaise', 'française', 'france', 'ordinateur', 'clavier', 'souris', 'ecran', 'écran',
  'fenetre', 'fenêtre', 'menu', 'panneau', 'couleur', 'couleurs', 'image', 'images', 'citation', 'citations',
  'source', 'sources', 'note', 'notes', 'historique', 'version', 'versions', 'sauvegarde', 'sauvegardes',
  'export', 'exporter', 'importer', 'fichier', 'fichiers', 'dossier', 'dossiers', 'recherche', 'chercher',
  'remplacer', 'statistique', 'statistiques', 'repetition', 'répétition', 'repetitions', 'répétitions',
  'prediction', 'prédiction', 'prédictions', 'mot', 'mots', 'phrase', 'ligne', 'texte', 'dans', 'avec', 'pour',
  'sans', 'tout', 'tous', 'etre', 'être', 'avoir', 'ai', 'as', 'avons', 'avez', 'ont', 'suis', 'es', 'sommes',
  'etes', 'êtes', 'sont', 'etait', 'était', 'etaient', 'étaient', 'sera', 'seront', 'aurait', 'aura', 'auront',
  'peu', 'tres', 'plus', 'moins', 'autant', 'aussi', 'ainsi', 'alors', 'puis', 'enfin', 'abord', 'ensuite',
  'dabord', 'd’abord', 'voici', 'voila', 'voilà', 'celui', 'celle', 'ceux', 'celles', 'cela', 'ceci', 'ca', 'ça',
  'bonjour', 'bonsoir', 'merci', 'adieu', 'salut', 'oui', 'non'
];

const COMMON_NEXT = {
  le: ['monde', 'temps', 'texte', 'silence', 'papier', 'livre'],
  la: ['page', 'phrase', 'vie', 'nuit', 'lecture', 'main'],
  les: ['mots', 'phrases', 'pages', 'outils', 'livres', 'gens'],
  un: ['endroit', 'texte', 'outil', 'livre', 'mot', 'instant'],
  une: ['page', 'phrase', 'image', 'citation', 'idee', 'note'],
  et: ['le', 'la', 'les', 'un', 'une', 'de'],
  de: ['la', 'le', 'ce', 'mon', 'son', 'tous'],
  a: ['la', 'le', 'un', 'une', 'chaque', 'travers'],
  'à': ['la', 'le', 'un', 'une', 'chaque', 'travers'],
  il: ['faut', 'est', 'y', 'ne', 'se', 'semble'],
  je: ['suis', 'ne', 'veux', 'pense', 'crois', 'peux'],
  ce: ['qui', 'que', 'texte', 'mot', 'n', 'livre'],
  qui: ['est', 'se', 'ne', 'veut', 'permet', 'compte'],
  ne: ['se', 'pas', 'peut', 'doit', 'sont', 'plus'],
  pas: ['de', 'le', 'la', 'les', 'un', 'une'],
  pour: ['le', 'la', 'les', 'un', 'une', 'ecrire'],
  dans: ['le', 'la', 'les', 'un', 'une', 'ce'],
  sur: ['le', 'la', 'les', 'un', 'une', 'ce'],
  avec: ['le', 'la', 'les', 'un', 'une', 'soin'],
  c: ['est', 'etait', 'est-ce'],
  'c’': ['est', 'etait'],
  d: ['un', 'une', 'autres', 'abord'],
  'd’': ['un', 'une', 'autres', 'abord'],
  l: ['on', 'ecriture', 'outil', 'auteur'],
  'l’': ['on', 'ecriture', 'outil', 'auteur']
};

const WORD_RE = /[A-Za-zÀ-ÖØ-öø-ÿŒœ0-9]+(?:['’\-][A-Za-zÀ-ÖØ-öø-ÿŒœ0-9]+)*/g;

// Accord grammatical : genre/nombre attendu après un déterminant.
// m = masculin, f = féminin, s = singulier, p = pluriel.
const DETERMINER_AGREEMENT = {
  le: ['ms'], la: ['fs'], les: ['mp', 'fp'], un: ['ms'], une: ['fs'],
  des: ['mp', 'fp'], du: ['ms'], au: ['ms'], aux: ['mp', 'fp'],
  ce: ['ms'], cet: ['ms'], cette: ['fs'], ces: ['mp', 'fp'],
  mon: ['ms'], ma: ['fs'], mes: ['mp', 'fp'],
  ton: ['ms'], ta: ['fs'], tes: ['mp', 'fp'],
  son: ['ms'], sa: ['fs'], ses: ['mp', 'fp'],
  notre: ['ms', 'fs'], nos: ['mp', 'fp'], votre: ['ms', 'fs'], vos: ['mp', 'fp'],
  leur: ['ms', 'fs'], leurs: ['mp', 'fp'],
  aucun: ['ms'], aucune: ['fs'], chaque: ['ms', 'fs'],
  quel: ['ms'], quelle: ['fs'], quels: ['mp'], quelles: ['fp']
};

// Petit lexique d'accord pour les mots fréquents (noms, adjectifs, titres…).
const WORD_AGREEMENT = {};
function addAgreement(feature, words) {
  words.split(/\s+/).forEach(function (word) { if (word) WORD_AGREEMENT[word] = feature; });
}
addAgreement('ms', 'monde temps texte silence papier livre endroit outil mot instant travers soin jour matin soir calme chapitre paragraphe verbe style carnet cahier recit esprit texte document livre recit histoire outil travail moment lieu chemin cote milieu centre bord fond haut bas cote');
addAgreement('fs', 'page phrase vie nuit lecture main image citation idee note ecriture langue voix pensee place part chose histoire regle faute erreur ligne couleur fenetre source sauvegarde recherche statistique repetition prediction suggestion proposition correction attention lettre phrase ecriture lecture vie page');
addAgreement('mp', 'mots textes livres outils gens carnets cahiers documents chapitres paragraphes verbes styles esprits moments lieux chemins cotes milieux centres bords fonds hauts bas soins');
addAgreement('fp', 'phrases pages images citations idees notes ecritures langues voix pensees places parts choses histoires regles fautes erreurs lignes couleurs fenetres sources sauvegardes recherches statistiques repetitions predictions suggestions propositions corrections attentions lettres');
addAgreement('ms', 'petit grand bon beau nouveau vieux jeune premier dernier seul simple clair doux lent libre propre juste exact complet local numerique francais important necessaire');
addAgreement('fs', 'petite grande bonne belle nouvelle vieille jeune premiere derniere seule simple claire douce lente libre propre juste exacte complete locale numerique francaise importante necessaire');
addAgreement('mp', 'petits grands bons beaux nouveaux vieux jeunes premiers derniers seuls simples clairs doux lents libres propres justes exacts complets locaux numeriques francais importants necessaires');
addAgreement('fp', 'petites grandes bonnes belles nouvelles vieilles jeunes premieres dernieres seules simples claires douces lentes libres propres justes exactes completes locales numeriques francaises importantes necessaires');

export function isAgreeingCandidate(previousWord, candidate) {
  const prev = String(previousWord || '').toLocaleLowerCase('fr-FR');
  const next = String(candidate || '').split(/\s+/)[0].toLocaleLowerCase('fr-FR');
  const required = DETERMINER_AGREEMENT[prev];
  if (!required) return true;
  if (!next) return false;
  const feature = WORD_AGREEMENT[next];
  if (!feature) return false;
  return required.indexOf(feature) !== -1;
}

export function extractWords(text) {
  const matches = String(text || '').match(WORD_RE);
  return matches || [];
}

export function applyCase(prefix, word) {
  const p = String(prefix || '');
  const w = String(word || '');
  if (!w) return w;
  if (p.length > 1 && p === p.toUpperCase() && p !== p.toLowerCase()) return w.toUpperCase();
  if (p && p[0] === p[0].toUpperCase() && p[0] !== p[0].toLowerCase()) {
    return w[0].toUpperCase() + w.slice(1);
  }
  return w;
}

let DICTIONARY = [];
let DICTIONARY_SET = new Set();
let FREQUENT_RANKED = [];
let PREFIX_INDEX = new Map();

export function setDictionary(words, frequentWords) {
  // La liste fournie par dictionary.js est deja en minuscules, unique et triee :
  // on evite un tri complet de 345 000 mots a chaque demarrage.
  const list = Array.isArray(words) ? words : [];
  DICTIONARY = list;
  DICTIONARY_SET = new Set(list);
  const seen = new Set();
  FREQUENT_RANKED = [];
  const freqInput = Array.isArray(frequentWords) && frequentWords.length ? frequentWords : COMMON_WORDS;
  freqInput.forEach(function (word) {
    const lower = String(word || '').trim().toLocaleLowerCase('fr-FR');
    if (!lower || seen.has(lower) || !DICTIONARY_SET.has(lower)) return;
    seen.add(lower);
    FREQUENT_RANKED.push(lower);
  });
  // Complete avec les mots frequents integres absents de la liste fournie.
  if (Array.isArray(frequentWords) && frequentWords.length) {
    COMMON_WORDS.forEach(function (word) {
      const lower = word.toLocaleLowerCase('fr-FR');
      if (seen.has(lower) || !DICTIONARY_SET.has(lower)) return;
      seen.add(lower);
      FREQUENT_RANKED.push(lower);
    });
  }
  // Index par prefixes : pour chaque prefixe, les 3 meilleures propositions
  // (par frequence). Recherche O(1) a la frappe.
  const index = new Map();
  for (let i = 0; i < FREQUENT_RANKED.length; i++) {
    const word = FREQUENT_RANKED[i];
    const maxLen = Math.min(word.length - 1, 16);
    for (let len = 2; len <= maxLen; len++) {
      const prefix = word.slice(0, len);
      let bucket = index.get(prefix);
      if (!bucket) {
        bucket = [];
        index.set(prefix, bucket);
      }
      if (bucket.length < 3) bucket.push(word);
    }
  }
  PREFIX_INDEX = index;
}

export function isDictionaryLoaded() {
  return DICTIONARY.length > 0;
}

export function getDictionarySize() {
  return DICTIONARY.length;
}

export function isDictionaryWord(word) {
  const lower = String(word || '').trim().toLocaleLowerCase('fr-FR');
  if (!lower) return false;
  return DICTIONARY_SET.has(lower);
}

export function predictCompletions(prefix, limit, extraWords) {
  const max = limit || 3;
  const rawPrefix = String(prefix || '');
  if (rawPrefix.length < 2 || !DICTIONARY.length) return [];
  const lowerPrefix = rawPrefix.toLocaleLowerCase('fr-FR');
  const results = [];
  const seen = new Set();

  // 0) Dictionnaire propre au document (mots ajoutés explicitement).
  (Array.isArray(extraWords) ? extraWords : []).forEach(function (raw) {
    const lower = String(raw || '').trim().toLocaleLowerCase('fr-FR');
    if (results.length >= max || !lower || lower === lowerPrefix) return;
    if (lower.indexOf(lowerPrefix) === 0 && !seen.has(lower)) {
      results.push(lower);
      seen.add(lower);
    }
  });

  // 1) Mots du dictionnaire classés par fréquence d'usage (verbes conjugués,
  // participes passés et formes courantes passent avant les mots rares).
  const indexed = PREFIX_INDEX.get(lowerPrefix);
  if (indexed) {
    for (let i = 0; i < indexed.length && results.length < max; i++) {
      const word = indexed[i];
      if (!seen.has(word) && word !== lowerPrefix) {
        results.push(word);
        seen.add(word);
      }
    }
  }

  // 2) Reste du dictionnaire par recherche dichotomique sur la liste triée.
  if (results.length < max) {
    let lo = 0;
    let hi = DICTIONARY.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (DICTIONARY[mid] < lowerPrefix) lo = mid + 1;
      else hi = mid;
    }
    for (let i = lo; i < DICTIONARY.length && results.length < max; i++) {
      const word = DICTIONARY[i];
      if (word.indexOf(lowerPrefix) !== 0) break;
      if (word === lowerPrefix || seen.has(word)) continue;
      results.push(word);
      seen.add(word);
    }
  }
  return results.map(function (word) { return applyCase(rawPrefix, word); });
}

export function predictNextWords(previousWord, limit) {
  const max = limit || 3;
  const prevRaw = String(previousWord || '').trim();
  if (!prevRaw || !DICTIONARY.length) return [];
  const prev = prevRaw.toLocaleLowerCase('fr-FR');
  const fallback = (COMMON_NEXT[prev] || []).filter(function (w) {
    const lower = String(w).toLocaleLowerCase('fr-FR');
    return DICTIONARY_SET.has(lower) && isAgreeingCandidate(prev, lower);
  });
  return fallback.slice(0, max).map(function (w) { return applyCase(prevRaw, w); });
}

export function currentWordContext(beforeText) {
  const before = String(beforeText || '');
  const wordMatch = before.match(/([A-Za-zÀ-ÖØ-öø-ÿŒœ0-9]+(?:['’\-][A-Za-zÀ-ÖØ-öø-ÿŒœ0-9]+)*)$/);
  if (wordMatch) {
    return { kind: 'completion', prefix: wordMatch[1] };
  }
  const prevMatch = before.match(/([A-Za-zÀ-ÖØ-öø-ÿŒœ0-9]+(?:['’\-][A-Za-zÀ-ÖØ-öø-ÿŒœ0-9]+)*)[\s\u00a0]+$/);
  if (prevMatch) {
    return { kind: 'next', previous: prevMatch[1], prefix: '' };
  }
  return { kind: 'none', prefix: '' };
}
