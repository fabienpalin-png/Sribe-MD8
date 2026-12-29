# ScribeMD 8 Cloud — serveur PHP/MySQL

Backend compatible avec la carte **Paramètres › Réglage serveur** de l'application (`src/js/cloud.js`)
et console d'administration web.

## Prérequis

- PHP 8.1+ avec `pdo_mysql` (extension `curl` recommandée pour la santé des hôtes)
- MySQL ou MariaDB
- HTTPS recommandé (le jeton Bearer circule dans l'en-tête `Authorization`)

## Installation

1. Copier le dossier `server/` sur l'hébergement (par exemple `/MD8-Cloud/`).
2. Créer une base MySQL et un utilisateur dédié.
3. Copier `db.local.example.php` vers `db.local.php` et renseigner les accès.
4. En ligne de commande, créer/mettre à jour les tables et le premier compte administrateur :

```bash
php install.php admin@exemple.fr 'mot-de-passe-solide'
```

`install.php` génère `secrets.local.php` (secret HMAC) s'il n'existe pas, crée ou migre les
tables (`md8_users`, `md8_workspaces`, `md8_devices`, `md8_invitations`, `md8_audit_log`) et
donne le rôle `admin` au compte indiqué. Relancer la commande avec le même e-mail change le mot
de passe.

5. Optionnel :
   - `instance.local.example.php` → `instance.local.php` : nom affiché par `health.php` ;
   - `cors.local.example.php` → `cors.local.php` : origines autorisées (par défaut `*`, sûr car
     l'API n'utilise pas de cookie, seulement le jeton Bearer) ;
   - `hosts.local.example.php` → `hosts.local.php` : hôtes vérifiés dans la console (Pi, OVH…).

## Console d'administration — `admin.php`

Ouvrir `https://exemple.fr/MD8-Cloud/admin.php` et se connecter avec un compte `role=admin`.

- **Santé des hôtes** : vérifie `health.php` de ce serveur et des hôtes déclarés dans `hosts.local.php`.
- **Utilisateurs** : création, rôle admin/utilisateur, quota de stockage (1–2048 Mo, appliqué à la
  synchronisation), réinitialisation de mot de passe, suppression.
- **Invitations / accès de test** : e-mail obligatoire ; l'approbation crée le compte si besoin,
  génère un lien unique de 15 min (`scribemd8://login?token=…`) et l'envoie automatiquement.
  Les invitations manuelles utilisent aussi un lien unique (validité 1–90 jours). Plus aucun mot de
  passe n'est demandé à l'invité dans l'application.
- **Demandes** : chaque demande de lien unique est validée dans la console ; l'approbation envoie le
  lien par e-mail. Le bouton « Renvoyer le lien » régénère un lien unique.
- **Appareils** : chaque `deviceId` authentifié par lien est enregistré ; révoquer un appareil
  invalide immédiatement son jeton, et « Renouveler le lien » le révoque puis renvoie un nouveau lien
  à l'adresse du compte.
- **Sauvegardes** : export JSON des comptes (sans mots de passe) et des espaces de travail dans
  `server/backups/` (accès web refusé par `.htaccess`), téléchargement et suppression.
- **Journal d'audit** : 100 dernières actions (connexions, synchronisations, opérations admin).

Sécurité : session PHP `HttpOnly`/`SameSite=Lax` (+ `Secure` en HTTPS), jeton CSRF sur tous les
formulaires, mots de passe hachés `password_hash()`.

## API

| Requête | Corps | Réponse |
|---|---|---|
| `GET health.php` | — | `{ok, server, version, build, db}` |
| `POST auth.php?action=request` | `{email, name?}` | `{ok, state:"pending", message}` (demande à valider en console) |
| `POST auth.php?action=exchange` | `{token|code, deviceId, deviceLabel}` | `{ok, token, user, deviceId}` |
| `POST auth.php?action=status` | — (Bearer) | `{auth:"token", user}` |
| `POST auth.php?action=login` | — | `410` — connexion par mot de passe désactivée pour l'application |
| `POST devices.php` | `{action:"list"|"revoke"|"renew", id?}` (Bearer) | liste / révocation / nouveau lien |
| `POST sync.php?action=pull` | `{deviceId}` (Bearer) | `{revision, data}` |
| `POST sync.php?action=push` | `{deviceId, baseRevision, data}` (Bearer) | `{revision}` ou `409 {revision, data}` |
| `GET invite.php?code=…` | — | page de création de compte par invitation |
| `POST md8_review_api.php?action=create` | `{docId,title,markdown,images,reviewer,comments}` (Bearer) | `{token, url, expires_at}` |
| `GET review.php?t=…` | — | page de relecture hébergée (contenu lecture seule + commentaires) |
| `POST review.php?t=…&action=comment` | `{author, quote, message}` | `{ok, comment}` (enregistré en base) |

Connexion application : aucun mot de passe. `request` crée une demande en attente (5/heure/IP) ;
l'administrateur l'approuve dans la console, qui envoie un lien unique (usage unique, 15 min) et un
code de secours à 8 caractères. `exchange` consomme le lien ou le code (5 échecs/15 min/IP), associe
l'appareil et émet un jeton contenant l'appareil ; une révocation coupe donc l'accès immédiatement.
La console d'administration garde sa connexion par mot de passe.

Le jeton est signé HMAC-SHA256, valable 90 jours, sans état côté serveur. La synchronisation
stocke pour chaque utilisateur un espace JSON unique (`docs`, `images`, `files`, `customFolders`,
`mediaFolders`) avec contrôle de révision optimiste : si un autre appareil a poussé entre-temps,
le serveur répond `409` avec sa version et le client rejoue la fusion à trois points. Le quota de
l'utilisateur est vérifié à chaque `push` (`413 Quota de stockage depasse`).

## Liens de relecture hébergés

`md8_review_api.php?action=create` (authentifié Bearer) crée une ligne `md8_reviews` avec un
jeton aléatoire, le contenu Markdown, les images (data URL) et les commentaires initiaux
(`md8_review_comments`). Le lien public `review.php?t=…` affiche tout le contenu en lecture seule
et n'active que les commentaires ; chaque commentaire envoyé est enregistré côté serveur et
réapparaît après rechargement. Durée par défaut : 30 jours (`expires_days` 1–365). En l'absence
de serveur connecté, l'application retombe sur la page autonome `review.html#data=…`.

## Demandes de test et mises à jour

- `request.php` (public, POST JSON ou formulaire) : enregistre une demande de lien de test depuis
  le mini-site OVH (champ anti-robot `website`, 5 demandes/heure/IP, doublon en attente ignoré).
  La console › **Demandes de test** permet d'approuver (crée le compte si besoin, envoie un lien
  unique de 15 min par e-mail) ou de refuser.
- `update.php` (public, GET) : renvoie la version active publiée (`version`, `build`, `notes`,
  `download_url`, `schema_version`). La console › **Publications / mises à jour** publie ou
  réactive une version ; si son `schema_version` est inférieur à `MD8_SCHEMA_VERSION`, la case
  « Confirmer le retour arrière » est obligatoire.

## E-mails de connexion

Copier `mail.local.example.php` vers `mail.local.php` et renseigner `from`, `from_name` et
`reply_to`. Lorsqu'une demande est approuvée dans la console, le lien unique (15 min) et son code de
secours sont envoyés par `mail()` à l'adresse du demandeur. Le bouton « Renvoyer le lien » en génère
et en envoie un nouveau. Pour une délivrabilité fiable, configurez un vrai SMTP côté PHP.

## Sécurité du déploiement

- Ne jamais versionner `db.local.php`, `secrets.local.php`, `cors.local.php`, `instance.local.php`,
  `hosts.local.php`.
- Le `.htaccess` fourni refuse ces fichiers et les `.sql`/`.md` sous Apache ; sous nginx, ajouter :

```nginx
location ~ ^/MD8-Cloud/.*\.(local\.php|local\.example\.php|sql|md)$ { deny all; }
location ^~ /MD8-Cloud/backups/ { deny all; }
```

- `install.php` refuse toute exécution web (CLI uniquement).
