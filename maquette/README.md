# Maquette bureau ScribeMD 8 (v0.1)

Maquette HTML/CSS statique — aucune dépendance, aucun build.

## Ouvrir

Ouvrir `index.html` dans un navigateur (double-clic suffit), puis choisir un écran :
- `accueil.html` — Accueil / Bibliothèque locale (écran 01)
- `editeur.html` — Éditeur, écran nu par défaut, avec une image sélectionnée et sa barre simple
  (taille S/M/L, alignement, légende, remplacer, supprimer) (écran 02)
- `relecteur.html` — Mode Relecteur : corrections locales + onglet commentaires (écran 02b)
- `citations.html` — Citations, notes de bas de page et sources (écran 02c)
- `recherche.html` — Rechercher/remplacer dans le document et la bibliothèque (écran 02d)
- `historique.html` — Historique des versions et corbeille (écran 02e)
- `lecture.html` — Mode lecture seul plein écran (écran 02f)
- `livre.html` — Projet livre, chapitres et compilation PDF/DOCX/EPUB (écran 02h)
- `menu.html` — Menu en accordéons courts, fenêtre de choix et palette Ctrl+K, clavier d'abord (écran 03)
- `reglages.html` — Écriture, apparence, stockage local, correction et images (écran 04)
- `sauvegarde.html` — Sauvegarde automatique, restauration et exports (écran 04b)
- `aide.html` — Aide, raccourcis modifiables et dialogues système (écran 05)

Les polices Literata et OpenDyslexic sont fournies dans `fonts/` (une copie locale, licence
OFL, pour que la maquette fonctionne hors ligne sans dépendre de MD7).

## Écrans livrés

Tous les écrans de la maquette v0.1 sont disponibles depuis `index.html`.

## Principes de la maquette

- Papier chaud, encre, terre cuite, sauge ; Literata pour le texte, sans-serif pour l'interface.
- Démarrage direct sur le dernier document ouvert, prêt à écrire (la bibliothèque est un écran
  secondaire).
- Markdown reconnu nativement et transformé automatiquement pendant la frappe, sans mode aperçu.
- Écran d'écriture nu au centre : titre discret, état de sauvegarde, texte centré.
- Bascule de documents à gauche (un clic) et sommaire cliquable à droite (un clic vers un titre) ;
  les deux panneaux se replient pour écrire au calme.
- Outils à la demande : barre contextuelle à la sélection, menu, clic droit, `/`, Ctrl+K.
- Local d'abord : indicateur « Local · aucune connexion requise », pas de rouge anxiogène.
