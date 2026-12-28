# Mini-site OVH — ScribeMD 8

Site vitrine statique (aucune dépendance externe) : présentation, téléchargements, dernière
version publiée et demande de lien de test cloud.

## Fichiers

- `index.html`, `style.css`, `site.js` : page complète.
- `config.js` : URLs à adapter après déploiement (`cloudUrl`, `appUrl`, `piUrl`, `downloads`).

## Déploiement OVH

1. Déployer le backend `server/` (par exemple dans `/MD8-Cloud/`) et créer le compte admin.
2. Adapter `config.js` :
   - `cloudUrl: '/MD8-Cloud'` (chemin du backend PHP sur le même domaine) ;
   - `appUrl: '/MD8/'` (application web) ;
   - `downloads.windows` etc. avec les URLs réelles des binaires (sinon « Bientôt disponible »).
3. Envoyer `site/*` dans `www/jeux/MD8/` par FTP (mêmes précautions que MD7 : chemins relatifs).
4. Dans la console d'administration (`/MD8-Cloud/admin.php`), section **Demandes de test** :
   les demandes envoyées depuis le formulaire arrivent en file d'attente ; « Approuver » crée une
   invitation de 14 jours à envoyer (lien affiché) ou l'invitation peut être copiée.
5. Section **Publications / mises à jour** : publier version, build, notes et URL de téléchargement.
   Le mini-site et l'application (`update.php`, Pi prioritaire puis OVH en secours) lisent la
   version active. Un retour arrière vers un schéma plus ancien exige la case de confirmation.
