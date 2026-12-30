# ScribeMD 8 — cadrage, périmètre et maquette bureau

> Document de travail — 2026-12-26. Aucune ligne de code v8 n'est écrite à ce stade.
> Emplacement cible du projet : `C:\Users\USER\Documents\Default Project\MD8\v1\`.
> Objectif : construire la version 8 **du bureau vers le cloud**, en remplaçant la 7 plus tard.
> La version 7.17 reste en production, intacte, pendant toute la construction.

## 0. Décisions validées

- **Périmètre MVP** validé : médiathèque et relecture reportées après le bureau ; **IA hors
  périmètre v8** (outil optionnel éventuel plus tard, à la demande uniquement, jamais
  automatique).
- **Stockage local : SQLite** dans l'application, pas `localStorage`. Sauvegarde dans un
  fichier `.md` possible, avec une stratégie pour l'historique et les commentaires (voir §4).
- **Emplacement du projet : `MD8/v1/`** (nouveau dossier, la 7 reste dans `MD7/`).
- **Maquette** : on commence par une maquette (écrans HTML/CSS) avant le prototype Tauri.
- **Cibles serveur** : l'**auto-hébergement de l'utilisateur (FTP + MySQL)** est la
  première solution serveur ; viennent ensuite les **Drive** (Nextcloud/WebDAV en premier,
  puis Google Drive, OneDrive, iCloud et le maximum de fournisseurs possibles). L'hébergement
  **ScribeMD OVH/Pi est une offre de test / dépannage limitée**, pas la solution principale.
  Une **console d'administration** gérera les utilisateurs et les demandes de test sur
  OVH/Pi ; le Pi assure la continuité de la plateforme de test si OVH est hors ligne.
- **Mac/iOS** : pas de Mac pour l'instant, mais un **iPad + un compte Apple**. iOS est donc
  une cible réelle ; il faudra un Mac (prêté, loué ou CI macOS) pour compiler/signer, ou
  passer par TestFlight.
- **PWA comme pont mobile** : en attendant les applications natives, l'application web
  est configurée en PWA (manifeste + service worker + icônes) pour être installable sur
  Android et iOS directement depuis le navigateur, avec icône, lancement plein écran et
  cache partiel hors ligne. Voir `site/`.
- **Projet livre confirmé** : la v8 compile plusieurs documents en un **livre** (chapitres et
  parties, table des matières, exports PDF/DOCX/EPUB sobres). Les chapitres restent des
  documents Markdown de la bibliothèque.
- **Outils prioritaires ajoutés à la maquette V8** : recherche/remplacement (document +
  bibliothèque), historique des versions & corbeille, mode lecture, actions de bibliothèque
  (renommer, déplacer, dupliquer, épingler, export, corbeille, sélection multiple),
  sauvegarde/export complet, projet livre/chapitres.

## 1. Philosophie : écrire sans être perturbé, outils accessibles simplement

C'est l'idée fondatrice de la v8. Elle se traduit par un **manifeste** de conception :

1. **Le logiciel ouvre sur le dernier document ouvert, prêt à écrire.** Au lancement, on
   arrive directement dans l'éditeur, sur le texte en cours, curseur disponible : pas
   d'accueil, pas de tableau de bord, pas de clic préalable. Le premier lancement (aucun
   document) ouvre une page blanche prête à écrire. La bibliothèque existe, mais elle est
   **secondaire** (bouton Bibliothèque, menu, Ctrl+P) ; c'est un espace de rangement, pas un
   passage obligé.
2. **L'écran d'écriture est nu par défaut.** Le document occupe l'espace ; pas de barre
   d'outils envahissante. L'en-tête se réduit au titre, à l'état de sauvegarde et à un bouton
   menu discret. Deux repères discrets restent disponibles en un clic : la **liste des
   documents à gauche** pour basculer d'un texte à l'autre, et le **sommaire à droite** pour
   sauter directement à un titre ; les deux se replient et disparaissent en mode zen/focus.
3. **Le Markdown est reconnu nativement et automatiquement pendant la frappe.** Pas de mode
   « aperçu » à activer, pas de bouton « convertir » : dès qu'on tape `# `, `## `, `**gras**`,
   `*italique*`, `` `code` ``, `> citation`, `- liste`, `---`, `[lien](…)` ou `![](…)`, le
   bloc se transforme en direct dans la page, sans quitter le clavier. Le texte source
   Markdown reste la vérité du document (lisible partout, exportable tel quel) ; un mode
   source brut reste disponible pour ceux qui veulent voir la syntaxe. Raccourcis de saisie
   (Entrée, Tab, `**`, `>` puis espace…) : tout se fait au clavier.
4. **Les outils sont à un geste, jamais imposés ; le clavier d'abord.** Le menu n'est pas
   un long menu déroulant : c'est une pile d'**accordéons courts** (un seul volet ouvert à la
   fois, les autres repliés avec un compteur). Les actions à choix multiples (exporter,
   réglages avancés) ouvrent une **petite fenêtre de choix** dédiée. S'y ajoutent le clic droit
   contextuel, le menu `/` dans le texte et la **palette de commandes** (Ctrl+K / Cmd+K) qui
   retrouve tout par son nom. **Le clavier est la voie principale** : flèches, Entrée, Échap,
   Maj+Tab, raccourcis affichés partout et modifiables ; la souris reste un confort, jamais
   une obligation.
5. **Rien ne coupe la frappe.** Sauvegarde automatique silencieuse (simple témoin discret),
   notifications différées ou non modales, jamais de pop-up pendant l'écriture. Les conflits
   et mises à jour attendent une pause ou l'ouverture du menu.
6. **Simplicité et efficacité d'abord ; la profondeur vient ensuite.** Les menus sont simples
   au premier regard : quelques entrées évidentes, comprises en un coup d'œil. Mais rien
   n'est retiré pour autant : chaque entrée ouvre un sous-menu ou un panneau qui va au bout
   des possibilités (options d'écriture, apparence, export, historique, stockage, raccourcis,
   etc.). La simplicité apparente ne doit jamais empêcher de tout faire : elle cache la
   complexité sans la supprimer. La palette Ctrl+K et la recherche d'actions sont le filet
   d'accès universel.
7. **Orienté édition de livre, pas mise en page (PAO).** Le logiciel n'est pas un outil de
   maquette : pas de colonnes, de cadres, de polices par bloc ni de flottages complexes.
   On peut en revanche, pour un rendu d'édition sobre et lisible : ajuster la **taille d'une
   image** (petite / moyenne / grande), son **alignement** (gauche / centre / droite), une
   **légende**, les styles de titres et les séparateurs. Tout reste très simple, tourné vers
   le texte et le livre (chapitres, titres, citations, images illustratives, export/impression
   sobre).
8. **Le mode écriture avant tout.** Un mode « Écriture » (par défaut) où les outils
   n'apparaissent que sur demande (sélection, survol du bord, raccourci), à côté des modes
   zen, machine à écrire et focus paragraphe déjà présents.
9. **Les données restent à l'utilisateur.** Locales d'abord, exportables, en Markdown natif.
   On peut tout fermer, tout éteindre, rouvrir : rien n'est perdu.
10. **La sécurité par l'historique, pas par la peur.** Sauvegardes locales continues et
    versions discrètes ; restaurer est un geste simple, sans avertissements anxiogènes.

### Propositions complémentaires pour la v8

- **Palette de commandes (Ctrl+K)** : écrire « ouvrir », « exporter docx », « mode sombre »…
  et exécuter sans naviguer dans les menus. Cohérent avec l'idée d'accès simple.
- **Accueil épuré** : au lancement, soit le dernier document ouvert, soit une bibliothèque
  sobre (Continuer / Nouveau / Ouvrir) ; pas de tableau de bord surchargé.
- **Capture rapide** : raccourci global ou bouton « Note rapide » qui crée un document
  immédiatement sans dialogue (titre provisoire = date/heure), à classer plus tard.
- **Indicateur d'écriture discret** : compteur de mots/objectif optionnel, masquable ;
  statistiques disponibles dans un panneau à la demande.
- **Multi-documents sans onglets encombrants** : bascule rapide par palette (Ctrl+P) ou
  bibliothèque ; au plus un onglet/fil d'Ariane discret si besoin.
- **Focus et rythme** : police/interligne/largeur (déjà prévus), fond papier, mode machine à
  écrire, plein écran d'écriture sans système.
- **Accessibilité** : dyslexie (OpenDyslexic), contraste, navigation clavier complète,
  lecteurs d'écran, taille de police système.
- **Fichiers portables** : le `.md` reste le format natif lisible partout ; l'enrichissement
  ScribeMD (historique, commentaires, images) vit dans un compagnon ou un bundle (§4).
- **Sécurité et reprise** : détection de fermeture brutale, journal de secours local,
  restauration immédiate du document en cours.
- **IA à la demande, jamais automatique** : si l'IA revient plus tard, elle reste un outil
  explicitement appelé (reformuler un passage), désactivable, sans intervention pendant la
  frappe. Rien n'est décidé pour l'instant.

## 2. Inventaire des fonctions de la 7.17 et sort v8

Légende : **V8** = première version 8 ; **V8.x** = après la première publication ou après
la connexion serveur ; **Reporté** = pas prioritaire, réévalué plus tard.

### Édition

| Fonction 7.17 | Sort v8 | Remarque |
|---|---|---|
| Éditeur WYSIWYG par blocs + mode source Markdown | **V8** | Cœur réutilisé |
| Titres, listes, citations, code, séparateur, gras/italique/barré, liens | **V8** | |
| Images dans le document (taille sm/md/lg, suppression) | **V8** | Images stockées dans le dossier de données local |
| Annuler / rétablir, raccourcis clavier | **V8** | |
| Menu slash `/` | **V8** | |
| Barre d'outils (masquable, apparaît à la demande) | **V8** | Repensée selon le manifeste §1 |
| Menu contextuel au clic droit | **V8** | |
| Rechercher et remplacer (Ctrl+H) | **V8** | |
| Sommaire latéral, table des matières | **V8** | Repliable, non intrusif |
| Modes zen, machine à écrire, focus paragraphe | **V8** | |
| Préférences d'écriture (police, taille, interligne, largeur, dyslexie, sauvegarde auto) | **V8** | |
| Raccourcis clavier modifiables | **V8** | |
| Mode sombre | **V8** | |
| Correcteur Grammalecte local + surlignage + clic sur faute | **V8** | Fonctionne hors ligne |
| Aide intégrée | **V8** | Contenu adapté à la v8 |
| Notes de bas de page | **V8** | Déjà dans le moteur Markdown |
| Statistiques (mots, phrases, répétitions, graphiques) | **V8** | Graphiques embarqués |
| Export `.md` | **V8** | |
| Export `.docx` | **V8** | Vrai `.docx` à terme |
| Import `.md` | **V8** | |
| Palette de commandes (Ctrl+K), capture rapide | **V8** | Nouvelles fonctions proposées |
| Reformulation IA (`/reword.php`) | **En suspens** | Décision ultérieure ; à la demande uniquement |

### Documents et stockage local

| Fonction 7.17 | Sort v8 | Remarque |
|---|---|---|
| Multi-documents locaux, sauvegarde auto | **V8** | SQLite local, sauvegarde silencieuse |
| Bibliothèque / gestionnaire de documents, recherche | **V8** | Écran d'accueil du bureau |
| Corbeille, restauration | **V8** | |
| Historique des versions local | **V8** | Sauvegardes continues + versions nommées |
| Ouvrir / enregistrer un fichier `.md` sur le disque | **V8** | Avec gestion historique/commentaires (§4) |
| Enregistrer sous, fichier lié, état modifié/enregistré | **V8** | Indicateur discret dans l'en-tête |
| Fichiers récents | **V8** | |
| Association `.md` / `.markdown` (double-clic) | **V8** | + ouverture par le système macOS/iOS/Android |
| Glisser-déposer d'un fichier dans la fenêtre | **V8** | À ajouter |
| Stockage local fiable (SQLite) | **V8** | Source de vérité de l'app |
| Sauvegarde/export de toutes les données locales | **V8** | Dossier de données + export |

### Médias, fichiers, relecture

| Fonction 7.17 | Sort v8 | Remarque |
|---|---|---|
| Médiathèque serveur (dossiers, renommer, déplacer, supprimer) | **V8.x** | Reportée ; médiathèque locale plus tard |
| Images distantes / médiathèque | **V8.x** | Nécessite le serveur |
| Gestionnaire de fichiers serveur | **V8.x** | Le bureau utilise le disque local |
| Relecture / commentaires (`review.php`) | **V8.x** | Reportée ; modèle de commentaires à prévoir pour le transfert fichier (§4) |
| Liens de relecture, décisions | **V8.x** | |

### Comptes, synchronisation, hébergement

| Fonction 7.17 | Sort v8 | Remarque |
|---|---|---|
| Fonctionnement sans compte | **V8** | Défaut du bureau |
| Connexion mot de passe / inscription | **V8.x** | Étape serveur |
| Lien magique par e-mail | **V8.x** | |
| Session persistante, jeton API | **V8.x** | |
| Appareils de confiance, révocation, lien de secours | **V8.x** | |
| Synchronisation documents (`contentHash`/`baseHash`, 409, fusion) | **V8.x** | Contrat serveur à préciser |
| Multi-endpoints Pi/OVH et bascule automatique | **V8.x** | |
| Profils d'hébergement (local, ScribeMD, auto-hébergé, Drive) | **V8.x** | Voir §5 |
| Auto-hébergement FTP + MySQL | **V8.x** | **Première étape serveur** : assistant de configuration dans l'app / `install.php` |
| Drive (Nextcloud/WebDAV d'abord, puis Google, OneDrive, iCloud…) | **V8.x** | Fonctions limitées selon le fournisseur (§5) |
| Demande de lien de test cloud (OVH/Pi) | **V8.x** | Offre de test/dépannage limitée, via la console d'administration |
| Console d'administration OVH/Pi | **V8.x** | Utilisateurs, invitations/test, appareils, santé, sauvegardes |
| Pi = continuité de la plateforme de test si OVH hors ligne | **V8.x** | Réplication + bascule (offre limitée) |
| Synchronisation serveur Pi ↔ OVH | **V8.x** | Côté serveur |
| File d'attente hors ligne | **V8.x** | Utile à partir de la sync |
| Verrou par code hors ligne | **V8.x** | Option, jamais bloquant au lancement |

### Web, cloud, administration

| Fonction 7.17 | Sort v8 | Remarque |
|---|---|---|
| PWA (manifeste, service worker, installation) | **V8** | Déjà en place sur `site/` et `v1/site/`. Installable sur Android/iOS. |
| Page de téléchargement | **V8 cloud** | Ajouter macOS et iOS |
| Multi-hôtes / bascule de secours | **V8.x** | |
| `install.php` existant | **V8.x** | À adapter pour l'auto-hébergement |
| Synchronisation BDD Pi/OVH | **V8.x** | |
| Ancienne console `admin.php` | **Remplacée** | Par la console d'administration v8 |

## 3. Décisions d'architecture

| # | Décision | Choix |
|---|---|---|
| D1 | Réutiliser le cœur d'édition 7.17 dans la coque Tauri | **Oui** |
| D2 | Une seule interface pour bureau et cloud | **Oui** |
| D3 | Stockage local v8 | **SQLite** dans l'application, derrière une couche `storage` |
| D4 | Modèle local minimal | `documents(id, title, markdown, created_at, updated_at, content_hash, folder, trashed_at, linked_path)` + `versions(document_id, ts, markdown)` + `settings(clé, valeur)` + `assets` |
| D5 | Source unique des fichiers interface | Racine web source ; `MD8/v1/native` assemble son paquet par script |
| D6 | Contrat serveur | Hébergement abstrait derrière une interface ; **auto-hébergement FTP+MySQL (PHP/MySQL) dès la première étape serveur**, puis Drive par ordre de priorité (Nextcloud/WebDAV → Google Drive → OneDrive → iCloud → maximum de fournisseurs) ; OVH/Pi = test et dépannage limité |
| D7 | Cibles | Bureau : Windows, Linux, macOS. Mobile : Android, iOS. Build macOS/iOS sur un Mac ou CI macOS ; iPad + compte Apple disponibles |
| D8 | Emplacement v8 | **`MD8/v1/`** ; la 7 reste dans `MD7/` |

## 4. Format Markdown natif, fichier disque, historique et commentaires

Principe : **le `.md` reste le format natif**, lisible par n'importe quel outil. SQLite est la
source de vérité locale du bureau ; le fichier disque est un export/import synchronisé.

### Ce que contient le fichier `.md`

- **Par défaut : Markdown pur.** Aucune métadonnée propriétaire dans le texte. Titre, dates
  et identifiant restent dans SQLite.
- **Frontmatter YAML optionnel** (choix utilisateur) pour le minimum portable : `title`,
  `created`, `updated`, `tags`. Jamais d'historique ni de commentaires dans le corps.
- **Images** : références Markdown classiques (`![alt](assets/image.png)`) ; les fichiers
  vivent dans un dossier `assets/` à côté du `.md` (ou dans le dossier de données si non lié).
- **Commentaires et historique** : stockés à côté, pas dans le texte :
  - fichier compagnon `notes.md.scribemd.json` (ou dossier `notes.md.scribemd/`) contenant
    historique, commentaires, réglages du document ;
  - **bundle ScribeMD** (`.scribemd`, archive zip) pour transférer un document complet :
    `document.md` + `assets/` + `historique` + `commentaires` + `manifeste.json` ;
  - à l'ouverture d'un `.md` seul, l'historique et les commentaires restent locaux
    (SQLite) et l'interface l'indique clairement ; un bouton « Enregistrer le document
    complet (bundle) » permet l'échange avec une autre machine.

### Synchronisation fichier disque ↔ SQLite

- À l'enregistrement : écriture atomique du `.md` (fichier temporaire + renommage), contenu
  identique au Markdown du document.
- Détection de modification externe par empreinte + date ; si le fichier a changé hors de
  l'app : proposition de fusion à trois points (dernier instantané connu dans SQLite),
  sinon conservation d'une copie « version locale » — jamais d'écrasement silencieux.
- Un fichier lié à un document dont l'historique grandit : versions dans SQLite ; le
  compagnon n'est écrit que si l'utilisateur veut transférer historique/commentaires.

### Commentaires (pour la relecture future)

- Modèle local : `{ id, document_id, ancre, texte_cite, message, auteur, date, etat }`.
- Dans le `.md` seul : rien par défaut (Markdown pur). Option d'export « commentaires en
  notes de bas de page » ou « CriticMarkup » à l'export, sans polluer le fichier de travail.
- Dans le bundle/compagnon : commentaires structurés, relisibles sur une autre machine.

### 4.1 Gestion des images (V8)

Orientée livre : une image illustre le texte, elle ne se met pas en page comme dans un logiciel
de PAO.

- **Insertion** : bouton image, menu, `/image`, glisser-déposer dans la page, ou collage depuis
  le presse-papiers. Formats JPG, PNG, GIF, WebP, SVG (assaini), 8 Mo max par image.
- **Copie locale systématique** : toute image insérée est copiée dans le stockage de
  l'application (dossier de données / SQLite) pour rester disponible hors ligne même si le
  fichier d'origine bouge. Aucune image distante n'est chargée sans action explicite.
- **Fichier `.md` lié** : l'image est référencée en Markdown standard
  `![légende](assets/image.jpg)` ; les fichiers vivent dans un dossier `nom.assets/` à côté du
  `.md` (ou le dossier de données pour un document non lié). Le bundle `.scribemd` embarque
  images, historique et commentaires.
- **Syntaxe** : Markdown natif pour l'image et la légende (texte alternatif) ; attributs
  simples après l'image, compatibles 7.17 (`{sm}`, `{md}`, `{lg}`) et alignement
  (`{left}`, `{center}`, `{right}`). Par défaut : taille moyenne, centrée.
- **Image sélectionnée** : une seule barre simple — taille **S / M / L**, alignement
  **gauche / centre / droite**, **légende**, **remplacer**, **supprimer**. Pas de recadrage,
  rotation, habillage du texte, position libre ni effets.
- **Rendu** : bloc image centré (ou aligné), largeur relative à la colonne (≈ 40 % / 70 % /
  100 %), légende en petits caractères sous l'image, jamais de débordement sur mobile.
- **Image manquante** : cadre explicite à la place, avec le chemin et les actions
  « Relier… » / « Remplacer… » — jamais de point d'interrogation muet.
- **Rangement et réutilisation** : les images appartiennent au document ; le réglage
  « Copier les images dans le stockage local », la taille/l'alignement par défaut et la
  légende vivent dans Réglages → Images. Une médiathèque locale partagée reste en V8.x.
- **Synchronisation** (V8.x) : les assets voyagent avec le document, par le serveur ou le Drive.

### 4.2 Citations, notes et sources (V8)

Orienté livre, mais simple : des citations lisibles et référencées sans gestionnaire
bibliographique lourd.

- **Bloc de citation Markdown natif** : `> ` en début de ligne crée la citation ; la source
  est une ligne lisible en italique précédée d'un tiret cadratin :
  ```
  > « Texte de la citation »
  >
  > — Auteur, *Titre de l'ouvrage*, p. 42
  ```
  Le fichier reste du Markdown pur, ouvrable partout.
- **Styles simples** : **Retrait** (barre latérale, défaut), **Centrée** (sans barre),
  **Épigraphe** (centrée, ornement ❦, en tête de chapitre). Guillemets français « »
  ajoutés/retirés d'un clic.
- **Citation sélectionnée** : une barre simple — Style (Retrait/Centrée/Épigraphe),
  **Source…**, **Note**, « », **Supprimer**.
- **Notes de bas de page** : syntaxe Markdown standard `[^1]` (déjà gérée par la 7.17),
  définition en fin de document ; utilisées aussi comme références de source.
- **Panneau Citations & sources** (à droite) : onglets **Citations**, **Notes**, **Sources** ;
  liste ordonnée avec extrait, source et style ; « Aller au passage » amène au bloc ;
  « Modifier la source » édite auteur/titre/page.
- **Bibliographie optionnelle** en fin de document, générée à l'export (PDF/HTML/docx) à
  partir des sources ; pas de base externe type Zotero. La note reste la référence.
- **États** : citation sélectionnée, style changé, source vide, note insérée, bibliographie
  activée, citation supprimée.

### 4.3 Projet livre / chapitres (V8)

- Un **projet livre** = métadonnées (titre, sous-titre, auteur, langue) + **structure en
  parties et chapitres**. Un chapitre **est** un document Markdown de la bibliothèque
  (référence, pas copie) ; on peut aussi en créer un depuis le projet.
- Structure réordonnable (glisser-déposer ou clavier Alt+↑/↓), statut par chapitre
  (brouillon / en cours / terminé), compteur de mots, ouverture d'un chapitre dans
  l'éditeur en un clic.
- **Aperçu du livre** : page de titre + table des matières générée automatiquement (titres et
  pagination calculés à la compilation).
- **Compilation** : PDF livre sobre (format A5 / A4 / 6×9, pagination, page de titre, table
  des matières, en-tête courant optionnel), DOCX, EPUB, aperçu avant export. Pas de PAO :
  pas de colonnes, flottants ni positionnement libre.
- Le projet livre vit dans SQLite et part dans l'export complet et le bundle `.scribemd`.

### 4.4 Outils transverses V8

- **Rechercher / remplacer** : panneau simple (chercher, remplacer, options repliées : casse,
  mot entier, regex), résultats avec extraits cliquables, `Ctrl+H` dans le document,
  `Ctrl+Maj+F` dans toute la bibliothèque (SQLite FTS5). Le remplacer-tout crée une version
  d'historique « avant remplacement » et reste annulable.
- **Historique & corbeille** : sauvegardes automatiques locales (30 jours glissants),
  versions nommées conservées, aperçu avec différences, restauration sans perte (la version
  courante reste dans l'historique), corbeille avec restauration / suppression définitive,
  récupération après fermeture brutale.
- **Mode lecture** : lecture seule plein écran, sans outils d'édition ; Literata, papier
  chaud, largeur réglable, `Aa` (taille/police) et thème, sommaire par-dessus la page,
  progression discrète, chapitres enchaînés dans un projet livre, `Échap` pour revenir.
- **Actions de bibliothèque** : renommer (`F2`), déplacer vers un dossier (`Ctrl+M`),
  dupliquer (`Ctrl+D`), épingler, exporter `.md` (`Ctrl+E`), mettre à la corbeille (`Suppr`) ;
  sélection multiple avec barre d'actions groupées ; nouveau dossier ; recherche globale.
- **Sauvegarde & export** : sauvegarde automatique dans un dossier choisi par l'utilisateur
  (fréquence, rétention 30, images incluses, contrôle d'intégrité), restauration guidée avec
  copie de sécurité préalable, export complet `.zip` (base SQLite, images, réglages,
  historique, projets livre), export « Markdown + assets », export par document (`.md`,
  `.docx`, `.html`, PDF livre, bundle `.scribemd`).

## 5. Hébergement et serveurs (vue d'ensemble)

Couche `hosting` commune avec des **profils** : un seul actif à la fois, le document reste
local-first.

| Type | Priorité / rôle | Fonctionnalités |
|---|---|---|
| `local` | Défaut bureau | Tout le bureau, SQLite, fichiers disque ; aucun réseau |
| `selfhosted` | **1re solution serveur** (avec les Drive) | Serveur de l'utilisateur en PHP/MySQL, dès la première étape serveur : assistant FTP (hôte, port, TLS, utilisateur, mot de passe, dossier) + MySQL (hôte, port, base, utilisateur, mot de passe) ; déploiement de l'app cloud + `install.php` ; comptes, sync, versions, commentaires, médias, appareils |
| `drive` | **Solution principale** pour les utilisateurs sans serveur | Sync de fichiers `.md` (+ `assets/` + bundle). **Ordre : Nextcloud/WebDAV d'abord**, puis Google Drive, OneDrive, iCloud et le maximum de fournisseurs possibles. Fonctions « serveur » (comptes multi-appareils, commentaires partagés, révisions centralisées) limitées ou absentes selon le fournisseur ; matrice de capacités à publier dans l'interface |
| `scribemd` (OVH/Pi) | **Test / dépannage limité** — ne pas présenter comme la solution | Accès sur demande de lien de test ; comptes, sync, appareils, gestion par la console d'administration. Fonctions volontairement limitées (pas d'offre principale). Le Pi assure la continuité si OVH est hors ligne |

Points spécifiques :

- **Nextcloud / WebDAV** : premier connecteur Drive (le plus simple et le plus complet,
  auto-hébergeable) ; puis **Google Drive**, **OneDrive**, **iCloud** et autres fournisseurs
  dans la mesure de leurs API.
- **iCloud** n'offre pas d'API publique complète hors écosystème Apple : sur iPad/iOS passer
  par le sélecteur de fichiers/iCloud Drive, sur Windows/macOS par le dossier iCloud Drive
  synchronisé localement. Performances et fonctions à préciser ; ne pas promettre plus que
  ce que le système expose.
- **Auto-hébergement FTP + MySQL** : l'assistant de configuration et le déploiement de
  l'application cloud font partie de la **première étape serveur** (pas après la sync
  OVH/Pi).
- **Console d'administration OVH/Pi** (V8.x) : comptes, invitations/liens de test, appareils,
  quotas, santé des deux hôtes, sauvegardes, publication des versions, journal d'audit.
- **Demande de lien de test** : depuis le site/app, formulaire de demande → l'admin crée
  l'accès et envoie un lien (ou lien magique) ; la console gère la file des demandes.
- **OVH indisponible** : pour la plateforme de test/dépannage, bascule automatique vers le
  Pi (mêmes données), puis retour à OVH quand il répond. Ce secours reste limité à l'offre
  de test et ne doit pas apparaître comme une solution d'hébergement principale.

## 6. Maquette bureau — écrans et états

Style conservé de la 7 : sobre, papier chaud, en-tête fin, accent discret, Literata + police
système, mode sombre optionnel. Fenêtre bureau : 1280 × 820 par défaut, redimensionnable.

### Écran 1 — Bibliothèque locale (écran secondaire, pas le démarrage)

> **Important :** l'application ne s'ouvre pas ici. Au lancement, elle ouvre directement le
> dernier document dans l'éditeur. La bibliothèque s'atteint par le bouton « Bibliothèque »
> de l'éditeur, le menu ou Ctrl+P.

- En-tête : logo ScribeMD, « Nouveau document », « Ouvrir un fichier », recherche.
- « Continuer » : derniers documents modifiés (titre, extrait, date).
- « Fichiers récents » : fichiers `.md` du disque.
- Bibliothèque locale, filtres (Tous, Sans dossier, dossiers), tri.
- Pied : « Local — aucune connexion requise », version, réglages.
- États : premier lancement (page blanche prête à écrire dans l'éditeur), bibliothèque
  remplie, recherche sans résultat, corbeille.

### Écran 2 — Éditeur (écran de démarrage et noyau de l'expérience)

- **Écran de démarrage** : rouvre le dernier document ouvert, curseur prêt à écrire ; premier
  lancement = page blanche. Aucun passage par l'accueil.
- **Centre nu** : titre discret en haut, texte centré, sauvegarde discrète.
- **Markdown vivant** : `# `, `## `, `**gras**`, `*italique*`, `` `code` ``, `> `, `- `,
  `---`, liens et images se transforment automatiquement pendant la frappe ; pas de bouton
  aperçu. Le mode source brut reste disponible.
- **Gauche** : liste des documents pour basculer en un clic (document actif surligné,
  « Nouveau document », « Toute la bibliothèque »).
- **Droite** : sommaire cliquable des titres (H1/H2/H3), un clic amène directement au passage,
  l'entrée active suit la lecture, avec une fine progression de lecture.
- Les deux panneaux se replient d'un clic et disparaissent en mode zen/focus.
- Sur demande : menu, barre d'outils à la sélection, clic droit, `/`, palette de commandes,
  compteur discret. Image sélectionnée : contrôles simples de **taille** (S/M/L),
  **alignement** (gauche/centre/droite) et **légende** — pas de mise en page PAO.
- États : nouveau document, document lié à un fichier, non enregistré, sauvegardé, fichier
  modifié à l'extérieur, mode hors ligne/local, panneaux repliés, modes zen / machine à
  écrire / focus.

### Écran 3 — Menu principal, palette et actions

- Menu compact en **accordéons** : Fichier, Édition, Affichage, Documents, Écriture, Aide —
  un seul volet ouvert à la fois, les autres repliés avec un compteur ; pas de long menu
  déroulant.
- Les actions à choix multiples (ex. Exporter : `.md`, `.docx`, `.html`, PDF sobre, bundle
  `.scribemd`) s'ouvrent dans une **petite fenêtre de choix** centrée, navigable au clavier
  (↑ ↓ Entrée Échap).
- Palette de commandes Ctrl+K (actions, documents, réglages) et bascule rapide Ctrl+P.
- **Clavier d'abord** : flèches pour parcourir, →/← pour ouvrir/replier, Entrée pour
  exécuter, Échap pour fermer ; raccourcis affichés et modifiables ; actions indisponibles
  grisées.

### Écran 4 — Écriture, apparence et stockage

- Apparence (police, taille, interligne, largeur, dyslexie), écriture (sauvegarde auto,
  modes, raccourcis), stockage (dossier de données, nombre de documents, taille, export de
  toutes les données, sauvegarde/restauration), correction locale.

### Écran 5 — Aide, raccourcis et états système

- Aide à sommaire latéral, bloc raccourcis modifiables avec conflits.
- Dialogues système : Ouvrir, Enregistrer sous, fermeture avec modifications non
  enregistrées, fichier modifié à l'extérieur, mise à jour disponible.
- État local : indicateur « Local » discret (pas de rouge anxiogène).

### Écran 02b — Relecteur (mode de l'éditeur)

- Passages fautifs surlignés dans la page ; clic sur un passage → bulle de suggestion
  (Entrée pour remplacer).
- Panneau à droite : onglet **Corrections** (Grammalecte local, hors ligne, rien n'est
  envoyé) avec propositions, catégories, remplacer / ignorer / ignorer la règle, « Tout
  corriger » ; onglet **Commentaires** (relecture partagée, V8.x) prévu dans le même panneau.
- Aucune pop-up pendant la frappe : l'analyse est lancée à la demande et les résultats
  attendent leur tour.

### Écran 02c — Citations & sources (panneau de l'éditeur)

- Dans la page : blocs de citation sélectionnables, styles Retrait / Centrée / Épigraphe,
  source en ligne, notes de bas de page `[^1]` ; barre simple quand la citation est
  sélectionnée (Style, Source…, Note, « », Supprimer).
- À droite : panneau onglets Citations / Notes / Sources, liste avec extrait, source et
  style, « Aller au passage », « Modifier la source », bascule « Bibliographie en fin de
  document » et « Guillemets français « » », boutons « Nouvelle citation » / « Insérer une
  note ».
- Tout reste en Markdown natif (blocs `>` et notes `[^1]`) ; la bibliographie est générée à
  l'export à partir des sources.

### Écrans complémentaires livrés dans la maquette

- **01 Bibliothèque — actions** : menu ⋯ par document, cases à cocher + barre d'actions
  groupées, « + Nouveau dossier », recherche globale.
- **02d Recherche & remplacement** : panneau à droite (chercher/remplacer, options repliées,
  résultats, remplacer/tout remplacer), occurrences surlignées dans le texte.
- **02e Historique & corbeille** : timeline des versions + aperçu avec différences, actions
  restaurer/comparer/nommer/exporter, corbeille (restaurer/supprimer définitivement).
- **02f Mode lecture** : lecture seule plein écran, typographie confortable, sommaire
  par-dessus, progression, chapitre suivant.
- **02h Projet livre & chapitres** : structure (parties/chapitres, glisser-déposer, statuts,
  compteurs), aperçu avec table des matières, panneau compilation (métadonnées, format,
  options, PDF/DOCX/EPUB).
- **04b Sauvegarde & export** : sauvegarde automatique (dossier, fréquence, rétention,
  intégrité), restauration, export complet `.zip`, exports par document.

### Fenêtres secondaires (V8 ou V8.x)

Médiathèque locale (V8.x) ; connexion/synchronisation et profils d'hébergement (V8.x).

## 7. Parcours à valider dans le prototype

1. **Premier lancement hors ligne** : ouvrir sans réseau, créer un document, écrire, fermer,
   rouvrir → contenu intact.
2. **Fichier disque** : Ouvrir un `.md` → modifier → Enregistrer → vérifier sur le disque ;
   modification externe → fusion/copie conservée.
3. **Bibliothèque** : créer 3 documents, renommer, supprimer, restaurer.
4. **Correction hors ligne** : Grammalecte sans réseau.
5. **Export** : `.md` et `.docx` sans réseau ; bundle complet avec historique.
6. **Réglages** : police/interligne/mode persistants après redémarrage.
7. **Écriture sans perturbation** : taper sans qu'aucune pop-up ne coupe la saisie ;
   outils accessibles via menu, clic droit, `/`, Ctrl+K.

## 8. Ordre de construction proposé

| Étape | Contenu | Porte de sortie |
|---|---|---|
| 0 | Cadrage validé | Ce document |
| 1 | **Maquette HTML/CSS** des écrans 1–5 dans `MD8/v1/maquette/` | Écrans relus et validés |
| 2 | Prototype cliquable dans la coque Tauri, données de démonstration | Parcours 1, 3, 6, 7 |
| 3 | Socle bureau local : SQLite, fichiers disque, éditeur réutilisé | Parcours 1–7 |
| 4 | Finition desktop : interface, accessibilité, modes, aide | Recette bureau complète |
| 5 | Connexion serveur : comptes, sync, conflits, médias, profils d'hébergement | Bureau synchronisable |
| 6 | Version cloud (même interface en web/PWA) + auto-hébergement FTP/MySQL + Drive Nextcloud, puis console d'administration OVH/Pi (test/dépannage) | Cloud publié |
| 7 | Binaires Windows/Linux/macOS/Android/iOS, signatures, page de téléchargement, bascule 7 → 8 | Version 8 en ligne |

## 9. Questions restantes

Aucune question bloquante : la maquette statique v0.1 est complète dans `MD8/v1/maquette/`.
Écrans livrés : `index.html` (planche), `accueil.html` (01 Bibliothèque locale + actions,
secondaire), `editeur.html` (02 Éditeur, démarrage), `relecteur.html` (02b Relecteur),
`citations.html` (02c Citations & sources), `recherche.html` (02d Recherche & remplacement),
`historique.html` (02e Historique & corbeille), `lecture.html` (02f Mode lecture),
`livre.html` (02h Projet livre & chapitres), `menu.html` (03 Menu & palette), `reglages.html`
(04 Écriture, apparence & stockage), `sauvegarde.html` (04b Sauvegarde & export),
`aide.html` (05 Aide, raccourcis & états système). Prochaine étape : relecture/ajustements
puis développement du prototype.

Décisions récentes enregistrées :
- **IA** : hors périmètre v8 pour le moment ; outil optionnel éventuel plus tard, toujours
  appelé explicitement et désactivable.
- **Drive** : Nextcloud/WebDAV en premier, puis Google Drive, OneDrive, iCloud et le
  maximum de fournisseurs possibles.
- **Auto-hébergement FTP + MySQL** : dès la première étape serveur.
- **OVH/Pi** : offre de test et de dépannage limitée, jamais présentée comme la solution
  principale ; la console d'administration gère les demandes de test.
