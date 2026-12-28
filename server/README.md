# ScribeMD 8 Cloud — serveur PHP/MySQL

Backend compatible avec la carte **Paramètres › Réglage serveur** de l'application (`src/js/cloud.js`).

## Prérequis

- PHP 8.1+ avec `pdo_mysql`
- MySQL ou MariaDB
- HTTPS recommandé (le jeton Bearer circule dans l'en-tête `Authorization`)

## Installation

1. Copier le dossier `server/` sur l'hébergement (par exemple `/MD8-Cloud/`).
2. Créer une base MySQL et un utilisateur dédié.
3. Copier `db.local.example.php` vers `db.local.php` et renseigner les accès.
4. En ligne de commande, créer les tables et le premier compte :

```bash
php install.php admin@exemple.fr 'mot-de-passe-solide'
```

`install.php` génère `secrets.local.php` (secret HMAC) s'il n'existe pas et crée les tables
`md8_users` et `md8_workspaces`. Relancer la commande avec le même e-mail change le mot de passe.

5. Optionnel : copier `instance.local.example.php` vers `instance.local.php` (nom affiché par
   `health.php`) et `cors.local.example.php` vers `cors.local.php` pour restreindre les origines.
   Sans `cors.local.php`, toutes les origines sont acceptées (`*`), ce qui convient au jeton Bearer
   sans cookie ; en production, restreindre aux origines de l'application.

## API

| Requête | Corps | Réponse |
|---|---|---|
| `GET health.php` | — | `{ok, server, version, build, db}` |
| `POST auth.php?action=login` | `{email, password}` | `{success, token, user}` |
| `POST auth.php?action=status` | — (Bearer) | `{auth:"token", user}` |
| `POST sync.php?action=pull` | `{deviceId}` (Bearer) | `{revision, data}` |
| `POST sync.php?action=push` | `{deviceId, baseRevision, data}` (Bearer) | `{revision}` ou `409 {revision, data}` |

Le jeton est signé HMAC-SHA256, valable 90 jours, sans état côté serveur. La synchronisation
stocke pour chaque utilisateur un espace JSON unique (`docs`, `images`, `files`, `customFolders`,
`mediaFolders`) avec contrôle de révision optimiste : si un autre appareil a poussé entre-temps,
le serveur répond `409` avec sa version et le client rejoue la fusion à trois points.

## Sécurité

- Ne jamais versionner `db.local.php`, `secrets.local.php`, `cors.local.php`, `instance.local.php`.
- Le `.htaccess` fourni refuse ces fichiers et les `.sql`/`.md` sous Apache ; sous nginx, ajouter :

```nginx
location ~ ^/MD8-Cloud/.*\.(local\.php|local\.example\.php|sql|md)$ { deny all; }
```

- `install.php` refuse toute exécution web (CLI uniquement).
