# ScribeMD 8 — prototype bureau

Version 8, construite **du bureau vers le cloud** : application locale-first (SQLite), utilisable
sans compte et sans réseau, avec un socle d'interface réutilisable pour la future version cloud.
La version 7 reste intacte dans `MD7/` (sauvegarde) ; la maquette validée est dans `maquette/`.

## Réorganisation de l’interface (2026-12-28)

- **Colonne de gauche** : bibliothèque (Docs, Fichiers, Corbeille, Histo) **et Paramètres généraux**
  (Écriture avec Recentrer le curseur, Apparence & affichage, Stockage local, Raccourcis clavier,
  Réglage serveur, Mise à jour — ces deux derniers en attente de connexion).
- **Colonne droite** : outils du document affiché uniquement — **Sommaire**, **Stats** (avec
  Rechercher / Remplacer par / Tout remplacer) et **Relecteur**. Le dictionnaire et le dictionnaire
  du document s’ouvrent en tuiles dans Relecteur (bouton Sortir) ; `Ctrl+Maj+D` ou la palette
  ouvrent aussi le dictionnaire. Le panneau Image est contextuel (clic sur une image). L’insertion
  (lien, tableau, image) est contextuelle via `/`, clic droit ou `Ctrl+K` et n’affiche que la tuile
  concernée. Aide / À propos s’ouvrent par le bouton **?** de l’en-tête.
- **Raccourcis** : `Ctrl+F` recherche, `Ctrl+H` historique, `Ctrl+Maj+D` dictionnaire, `Ctrl+Z`
  annuler (natif éditeur).
- **Dossiers Docs** : création de dossiers et sous-dossiers, navigation (Racine / fil d’Ariane /
  dossier parent), déplacement d’un document via son bouton ↪, renommage/suppression de dossier
  (confirmation en deux clics) et **export du dossier complet en ZIP** : document fusionné `.md`
  + dossier `images/` avec les images référencées renommées en chemins relatifs.
- **Conversions d’import/export** (`Ctrl+E` ouvre le choix du format) : export Markdown, HTML
  autonome, Word `.docx`, OpenDocument `.odt`, RTF, PDF (générateur minimal hors ligne), LaTeX
  `.tex` et livre EPUB `.epub` ; import `.md/.txt`, `.docx`, `.odt`, `.rtf`, HTML, EPUB et LaTeX
  par le bouton Importer. Tout est généré localement sans dépendance externe (`src/js/convert.js`,
  écriture ZIP dans `src/js/zip.js`, lecture ZIP pour les imports).
- **Médiathèque Fichiers (images et documents téléchargeables)** : onglet Fichiers avec dossiers
  et sous-dossiers (créer, renommer, supprimer, déplacer une image ou un fichier par son sélecteur
  de dossier, recherche globale), import d’images et de **documents téléchargeables** (PDF, DOCX,
  ODT, ZIP…) conservés localement avec nom, type et taille. Un document peut être téléchargé ou
  inséré dans le texte sous forme de **lien téléchargeable** `[nom](file:<id>)` (clic = téléchargement,
  troisième type « Fichier » dans la tuile Lien, flèche ↓ dans l’éditeur). Les images, fichiers et
  dossiers sont inclus dans l’export/restauration complet des données (JSON).
- **Polices manuelles** : bouton « Importer » pour ajouter une police `.ttf/.otf/.woff/.woff2`
  (5 Mo max) stockée localement et chargée via l’API `FontFace`, disponible dans l’éditeur et en
  mode lecture, aperçu dans la liste, suppression avec retour à Serif.
- **Raccourcis clavier éditables** : liste de 14 actions dans Paramètres › Raccourcis clavier ;
  clic sur un raccourci puis combinaison à capturer (Échap annule), détection des conflits,
  réinitialisation individuelle ou globale, persistance dans `shortcuts_v1` et application
  immédiate au clavier (les raccourcis par défaut restent disponibles).
- **Synchronisation cloud (client)** : carte Paramètres › Réglage serveur (adresse, e-mail,
  mot de passe, tester, connecter, déconnecter, synchroniser, synchronisation automatique toutes
  les 60 s). Contrat HTTP : `health.php`, `auth.php?action=login`, `sync.php?action=pull/push`
  avec révision et reprise sur `409`. Fusion à trois points des documents, images et fichiers
  (baseline locale `cloud_baseline_v1`), propagation des suppressions, union des dossiers,
  conflits résolus en conservant la version distante et une copie locale « version locale ».
- **Refonte bibliothèque et confort** : onglet Docs et bouton MD retirés de l’en-tête ; nouveau
  document = curseur dans le titre ; tuiles Documents dépliables au clic (Ouvrir, Renommer,
  Exporter, Lien de partage, Dupliquer, Dossier) avec étoile (toujours visible à la racine),
  lien cloud et poubelle ; glisser-déposer des documents/dossiers et des images/fichiers ;
  fil d’Ariane cliquable `Racine` et dépôt sur `Racine` ou la zone vide de la liste pour remettre
  un document, un dossier ou un fichier à la racine ; bouton Importer unique dans Fichiers ; corbeille en lecture
  impossible (« Modification impossible ») ; Paramètres repliables au clic sur le titre ;
  sommaire avec recherche seule, `Ctrl+F` limité à Rechercher/Remplacer ; menu contextuel
  Commentaires (Commenter en premier, sans mise en forme) et **lien de relecture web** épuré
  (`review.html#data=…`) ; aide dans le bloc central avec sommaire à gauche ; rappel Markdown à
  droite en mode code ; raccourcis affichés dynamiquement partout ; panneaux en bas sur écran
  étroit ou vertical avec dock Bibliothèque / Outils ; icône menu ouvrant la palette avec
  ascenseur.
- **Ajustements bibliothèque et exports (suite)** : onglet Docs remis, mot Bibliothèque retiré de
  l’en-tête et de la colonne ; clic sur un document = ouverture immédiate, bouton dédié pour
  déplier la tuile ; options d’export par document (8 formats + case « Associer les images »,
  ZIP avec `liens-images.txt` si des images sont inaccessibles) et par dossier (fusion ou non,
  format, images) ; arborescence des dossiers et sous-dossiers avec icônes de dépliage ; corbeille
  en lecture seule avec contenu visible et modifications ignorées ; Paramètres repliés par défaut
  en accordéon (une seule tuile ouverte) ; option « Markdown vivant » activable/désactivable ;
  recherche du Sommaire en haut ; lien de relecture demandant le nom du commentateur, affichant
  tout le contenu en lecture seule avec commentaires actifs ; sommaire de l’aide à droite ;
  panneaux du mode vertical deux fois moins hauts.
- **Serveur MD8 Cloud (PHP/MySQL)** dans `server/` : `health.php`, `auth.php` (connexion,
  jeton HMAC-SHA256 90 jours), `sync.php` (`pull`/`push` avec révision optimiste et `409` en cas
  de conflit), `install.php` (CLI : tables MySQL et premier compte), `schema.sql`, exemples de
  configuration locale et `.htaccess`. Validé sur le Pi avec PHP 8.4 + MariaDB (connexion,
  mauvaise authentification 401, pull/push, conflit 409, jeton). Voir `server/README.md`.
- **Console d’administration** (`server/admin.php`) : connexion admin par session + CSRF, santé des
  hôtes (`hosts.local.php`), utilisateurs (création, rôles, quotas 1–2048 Mo, mot de passe,
  suppression), invitations de test (`invite.php?code=…` avec e-mail imposé/note/durée),
  appareils de synchronisation (suivi et révocation → `403`), sauvegardes JSON téléchargeables,
  journal d’audit. Quota appliqué au `push` (`413`) et appareils suivis dans `sync.php`.
  Validé sur le Pi : connexion, création d’invitation, inscription par invitation, révocation
  d’appareil, sauvegarde, audit.
- **Aide** : se referme automatiquement dès qu’une autre action est déclenchée (clic hors aide,
  palette, onglet, raccourci clavier) et le bouton `?` bascule ouverture/fermeture.
- **Mises à jour** : l’application (carte Paramètres › Mise à jour, `src/js/version.js`) vérifie
  la version publiée via `update.php` sur le serveur configuré puis le Pi et OVH en secours,
  affiche version/build/notes et propose le téléchargement. La console d’administration publie
  les versions (version, build, notes, URL, schéma) et gère le retour arrière avec confirmation
  obligatoire si le schéma est antérieur au schéma serveur.
- **Mini-site OVH** (`site/`) : page vitrine statique sans dépendance externe (présentation,
  fonctions, téléchargements configurables, dernière version publiée, formulaire de demande de
  lien de test). Le serveur expose `request.php` (file d’attente des demandes, anti-robot et
  limite horaire) et `update.php` ; la console approuve/refuse les demandes et crée l’invitation.
  Validé en navigateur : rendu, version publiée, formulaire et envoi de la demande.
- **Liens de relecture hébergés** : si un serveur cloud est connecté, « Lien de relecture »
  demande le nom du commentateur puis appelle `md8_review_api.php?action=create` (doc, contenu
  complet, images, commentaires initiaux). Le lien `review.php?t=…` est servi par le serveur :
  contenu en lecture seule, commentaires enregistrés dans `md8_review_comments` et persistants
  après rechargement ; expiration 30 jours par défaut. Sans serveur connecté, repli sur le lien
  autonome `review.html#data=…`. Le bouton est aussi accessible sans commentaire existant.
- **Retour à la ligne dans un paragraphe** : `Entrée` (ou `Maj+Entrée`) insère un `<br>` dans le
  bloc courant, conservé en Markdown comme saut de ligne du paragraphe (les lignes de continuation
  sont fusionnées au rechargement et rendues avec `<br>`) ; une seconde `Entrée` sur la ligne vide
  crée un nouveau paragraphe. `Entrée` coupe aussi correctement un titre, une citation ou un
  élément de liste à la position du curseur.
- **Stockage & Cloud ScribeMD** : carte Stockage renommée avec choix **Local** (répertoire de
  sauvegarde local) ou **Cloud** (Nextcloud/WebDAV, Google Drive, OneDrive, Dropbox, iCloud) ;
  carte serveur renommée **Cloud ScribeMD** avec lien d’installation sur serveur personnel,
  choix **Mon serveur / Serveur Bêta test (OVH)**, e-mail et bouton **Demander l’accès** (envoi
  d’une demande à `request.php`). Côté serveur, l’approbation d’une demande crée l’invitation et
  envoie le lien de connexion par e-mail (`mail.local.php`), avec bouton de renvoi.
- En attente : déploiement effectif sur OVH/Pi (mini-site, serveur cloud), build des binaires
  Windows/macOS/Linux/Android/iOS, et wrapper mobile pour les stores (PWA déjà fonctionnelle,
  voir « Applications mobiles » ci-dessous).

## Ce qui fonctionne dans ce prototype (étape 2 → 3)

- **Démarrage direct** sur le dernier document ouvert (premier lancement : page blanche prête à écrire).
- **Éditeur Markdown vivant** : `# ` à `#### `, `> `, `- ` / `* ` / `+ `, `1. ` puis espace
  transforment le bloc en direct ; `---`, `***`, `___` + Entrée créent un séparateur ;
  `**gras**`, `__gras__`, `*italique*`, `_italique_`, `` `code` ``, `~~barré~~`,
  `[lien](https://…)` se forment automatiquement dès la fermeture, sans espace requis ;
  collage en texte brut.
- **Mode source Markdown brut** : bouton `MD` en haut à droite ou `Ctrl+Maj+M` ; le texte
  brut est éditable puis réappliqué à l'aperçu (titres, listes, citations, séparateurs…).
  Le document est affiché en encre neutre, sans couleur (les menus gardent leurs accents).
- **Menu slash au curseur** : taper `/` dans le texte ouvre un menu flottant au niveau du curseur
  (Titre 1/2/3, Citation, Liste, Séparateur, actions) ; filtrer en continuant à taper, `↑↓`
  choisir, `Entrée` valider, `Échap` fermer.
- **Titre dans l'en-tête** avec statistiques (mots, temps de lecture, mode, dernière modification) —
  un seul affichage du titre, éditable dans la barre de fenêtre.
- **Panneau de droite à bascule Sommaire / Statistiques** : mots, phrases, mots différents,
  diversité lexicale, caractères, longueur moyenne des phrases ; **répétitions** (mots-outils
  exclus par défaut, bascule possible), clic sur un mot ou une phrase pour surligner ses
  occurrences dans le document (surlignage bleu).
- **Bibliothèque entièrement dans la colonne de gauche** : onglets **Docs** (recherche, nouveau,
  importer, ouvrir un `.md` lié ; chaque document : ouvrir, épingler, dupliquer, renommer en ligne,
  exporter, corbeille avec confirmation en deux clics), **Images**, **Corbeille** (restaurer,
  supprimer définitivement) et **Histo** (historique du document courant). Sauvegarde automatique
  silencieuse, compteur de mots.
- **Panneaux redimensionnables et masquables** : glisser la bordure verticale entre le document et
  un panneau pour ajuster sa largeur (double-clic ou `Origine` pour réinitialiser, flèches au
  clavier), largeur mémorisée ; replier chaque panneau avec son bouton ou le menu Affichage, puis
  le réafficher d'un clic sur l'onglet de bord.
- **Palette de commandes** `Ctrl+K`, bascule de documents `Ctrl+P`, menu en accordéons courts.
- **Fichiers `.md` liés au disque** : ouvrir un fichier (dialogue natif Tauri ou File System Access
  API dans l'aperçu), l'enregistrer (`Ctrl+S` si lié) ou sous un autre nom, indicateur
  « Fichier : nom.md » dans l'en-tête ; le document reste aussi sauvegardé localement.
- **Historique des versions local** (colonne de gauche → onglet **Histo**, ou Menu → Documents →
  Historique des versions) : versions automatiques (toutes les 60 s max) et versions nommées
  manuelles (30 max par document), restauration avec création préalable d'une version « Avant
  restauration ». Exceptionnellement, l'historique affiche dans le **cadre central** la
  comparaison entre la version sélectionnée et le texte actuel : texte ajouté ou modifié en vert,
  texte supprimé en rouge barré ; les onglets de la bibliothèque gardent une hauteur fixe.
- **Menu et réglages intégrés dans la colonne de droite** (onglet **Menu**, bouton Menu ou
  `Ctrl+,`) : plus de fenêtre ni de tiroir flottant ; cases à cocher (sauvegarde auto, prédiction,
  panneaux), curseurs (taille, interligne, largeur), sélecteurs (police, thème clair/sombre),
  boutons de commandes (fichier, édition, insertion, lecture, aide, à propos, quitter) et
  stockage/export. Les réglages s'appliquent **en direct**. Le **mode sombre** couvre tous les
  panneaux, boutons, champs, menus, palette, gestion des images et de l'historique.
- **Prédiction de mots / autocorrection pendant la frappe** (activable dans Réglages → Écriture
  ou menu Écriture) : complétion du mot en cours à partir d'un **dictionnaire français hors
  ligne** (`src/js/dictionary.js`, ~346 000 mots — aucun mot appris ni déduit du document),
  classé par fréquence d'usage (50 000 formes les plus courantes : verbes conjugués,
  participes passés, formes fléchies passent avant les mots rares), et
  proposition du mot suivant ; les propositions après un déterminant respectent l'accord en
  genre et en nombre (`le/la/les/un/une/des/mon/ma…`). **Espace valide la proposition
  sélectionnée** (ex. `bonjou` + Espace → `bonjour `) et `↑`/`↓` permet de choisir parmi
  les propositions avant de valider ; **`Tab` ignore la proposition** sans modifier le texte
  tapé ; le clic accepte aussi, `Échap` masque. Aucune complétion n'est proposée pour un mot
  déjà complet du dictionnaire (l'espace reste alors un espace normal).
- **Relecteur local Grammalecte** (hors ligne, moteur embarqué dans `src/grammar/`) : bouton ✓
  dans l'en-tête, `Ctrl+R`, menu Édition ou onglet « Relecteur » du panneau de droite. Fautes
  surlignées par couleur (orthographe en rouge, grammaire en ambre, répétitions en bleu) avec
  légende ; **clic droit sur un mot surligné** ouvre ses propositions à valider (remplacer,
  ajouter au dictionnaire, ignorer) ; liste des propositions avec
  catégorie, message et suggestions cliquables : remplacer, ignorer, tout corriger ;
  l'analyse se relance automatiquement après modification quand l'onglet est ouvert.
  **Synonymes** : le clic droit sur un mot (normal ou surligné) propose jusqu'à 12 synonymes
  hors ligne (thésaurus `mythes-fr`, `src/js/synonyms.js`, ~36 000 entrées) ; un clic remplace
  le mot dans le document.
  **Commentaires** : sélectionner un passage → clic droit → « Commenter la sélection » ;
  onglet Commentaires du relecteur (surlignage ambre du passage, voir le passage, résoudre /
  rouvrir, supprimer), stockés localement par document.
  **Dictionnaire du document** : bouton « Ajouter au dictionnaire » sur un mot inconnu ou
  bouton « Dictionnaire du document (N) » pour ajouter/retirer des mots propre au document
  (stockés localement par document) ; ces mots ne sont plus signalés et servent aussi à la
  prédiction.
- **Panneau de droite** : onglets **Sommaire** (avec **Rechercher et remplacer** intégré en bas du
  sommaire), **Stats**, **Relecteur**, **Dictionnaire** (onglet de premier niveau à côté du
  relecteur), **Outils** (Insérer : lien, tableau, image ; Aide ; À propos), **Image** (réglages
  de l'image sélectionnée) et **Menu** (réglages et commandes avec curseurs, cases à cocher et
  boutons). Le panneau s'élargit automatiquement à 320 px pour ces onglets et reste redimensionnable.
- **Dictionnaire hors ligne** (onglet **Dictionnaire**, menu Édition → Dictionnaire, palette
  `Ctrl+K`, clic droit sur un mot, ou `/dictionnaire` dans le texte) : recherche d'un mot avec
  **définition** et **étymologie** (Littré, 12 000 mots courants, `src/js/lexique.js`),
  **synonymes** (thésaurus local), **famille / dérivés** et **mots proches / paronymes**
  cliquables ; recherche insensible aux accents et suggestions de mots proches si le mot est
  absent du lexique.
- **Liens** (menu Édition → Insérer un lien…, palette, `/lien` ou clic droit sur une sélection →
  Lien) : vers une **adresse externe** (https, e-mail ; normalisation automatique) ou vers un
  **document de la bibliothèque** (`[titre](doc:<id>)`) avec possibilité de choisir une **ancre
  vers un titre** du document cible (`doc:<id>#<ancre>` ; le titre est retrouvé et surligné à
  l'ouverture). Clic pour ouvrir, clic droit sur un lien pour l'ouvrir ou le modifier.
- **Images locales** : import par le disque (menu Édition → Insérer une image…, `/image`),
  glisser-déposer dans l'éditeur ou collage ; redimensionnement automatique (max 1 600 px),
  stockage local (`img:<id>`, plus de données binaires dans le Markdown). Un **clic sur une image**
  ouvre l'onglet **Image** de la colonne de droite (plus de barre flottante sur l'image) : aperçu,
  taille S/M/L, alignement gauche/centre/droite, **couleur** (couleur, noir et blanc, sépia), case
  **Légende** avec champ de saisie, remplacer, supprimer et accès à la bibliothèque d'images.
  Cliquer ailleurs dans le document désélectionne l'image et vide le panneau ; l'ensemble suit le
  thème clair/sombre. L'onglet **Outils → Insérer** propose aussi l'insertion d'image avec choix
  de la taille, de l'alignement et de la couleur avant import.
  L'onglet **Images** de la colonne de gauche liste les images importées (insérer, renommer en
  ligne, supprimer avec confirmation en deux clics) et permet d'en importer d'autres.
- **Tableaux Markdown** (menu Édition → Insérer un tableau…, `/tableau`) : syntaxe GFM
  `| … |` rendue en tableau éditable dans la page ; barre de gestion pour ajouter/retirer une
  ligne ou une colonne et supprimer le tableau ; `Tab` et `Entrée` déplacent le curseur entre
  les cellules (une ligne est créée après la dernière).
- **Mode lecture** plein écran (`Ctrl+L`, `Échap` pour quitter), sans lettrine : bouton `Aa`
  pour régler en direct **typographie**, **taille** et **interligne**, et bouton **Pages**
  optionnel (une page à la fois, Précédent/Suivant, flèches ← →, numéro de page).
- **Stockage local** : SQLite via Rust (`scribemd8.sqlite` dans le dossier de données de
  l'application) en mode Tauri ; repli `localStorage` dans le navigateur (aperçu). Les images
  importées font partie de l'export/restauration complet des données (JSON).

## Lancer l'aperçu navigateur

```powershell
cd "C:\Users\USER\Documents\Default Project\MD8\v1"
node tools/serve.mjs
# http://127.0.0.1:8108/
```

L'aperçu navigateur utilise le repli `localStorage` (mêmes fonctions que SQLite).

## Lancer l'application Tauri

Prérequis : Rust, Node (ou `cargo tauri`), WebView2 (Windows) / WebKitGTK (Linux).

```powershell
cd "C:\Users\USER\Documents\Default Project\MD8\v1"
npm install
npm run tauri dev
```

Sous WSL/Linux : `cargo tauri dev` depuis `src-tauri/` (ou `cd src-tauri && cargo check` pour
valider le socle Rust). Le build Windows peut être bloqué par Smart App Control sur ce PC
(voir `MD7/ETUDE-FAISABILITE-RUST.md`).

Aperçu Windows depuis WSL (compilation croisée `cargo-xwin`, contourne Smart App Control) :

```bash
cd "/mnt/c/Users/USER/Documents/Default Project/MD8/v1/src-tauri"
cargo xwin build --target x86_64-pc-windows-msvc
# -> target/x86_64-pc-windows-msvc/debug/scribemd8.exe
```

La copie prête à lancer pour l'aperçu est `dist/scribemd8-windows-preview.exe` (dossier ignoré
par git).

## Tests

```powershell
node tests/prototype.test.mjs
node --check src/js/markdown.js
node --check src/js/storage.js
node --check src/js/app.js
```

## Structure

```
MD8/v1/
  maquette/         maquette HTML/CSS validée (13 écrans)
  src/              interface de l'application (HTML/CSS/JS ES modules)
    js/markdown.js  fonctions Markdown pures (parse, sérialisation, TOC, transformations)
    js/storage.js   couche stockage (SQLite Tauri ou repli localStorage)
    js/lexique.js   dictionnaire hors ligne (définitions, étymologies, famille, paronymes)
    js/convert.js   conversions import/export (DOCX, ODT, RTF, PDF, LaTeX, EPUB, HTML)
    js/zip.js       écriture et lecture d’archives ZIP (sans dépendance)
    js/shortcuts.js raccourcis clavier éditables (logique pure)
    js/cloud.js     synchronisation cloud local-first (fusion, client HTTP)
  server/           backend PHP/MySQL (health, auth, sync, install)
  site/             mini-site vitrine OVH (statique, sans dépendance)
    js/app.js       application (éditeur, bibliothèque, palette, réglages, lecture)
  src-tauri/        coque Tauri 2 + commandes SQLite (rusqlite)
  tests/            auto-checks Node
```

## Prochaines étapes (voir CADRAGE.md)

1. Brancher le cœur d'édition 7.17 complet (barre contextuelle, annuler/rétablir robuste, IME).
2. Images locales (copie dans le stockage, taille S/M/L, alignement, légende).
3. Relecteur local Grammalecte, citations/sources, recherche/remplacement, historique/corbeille.
4. Fichiers système natifs (ouvrir/enregistrer `.md`, association), sauvegarde/export.
5. Projet livre/chapitres et compilation PDF/DOCX/EPUB.
6. Profils d'hébergement (auto-hébergé FTP+MySQL, Drive Nextcloud, etc.) puis version cloud.

## Applications mobiles (iOS / Android)

En attendant les applications natives, **l'application web s'installe comme une PWA** (Progressive Web App) :

- **Android** : ouvrir l'app dans Chrome, appuyer sur ⋮ → « Installer l'application »
- **iOS / iPadOS** : ouvrir l'app dans Safari, appuyer sur Partager → « Sur l'écran d'accueil »

Le manifeste (`manifest.webmanifest`) et le service worker (`service-worker.js`) sont déjà en place sur les deux sites (`site/` et `v1/site/`). Les icônes sont dans `icons/`.

Un **wrapper Tauri pour mobile** sera produit pour les boutiques d'applications quand la version bureau sera stabilisée (étape 7 de CADRAGE.md).
