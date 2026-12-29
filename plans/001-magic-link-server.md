# Plan 001 - Server magic-link auth and devices

Status: DONE

## Goal
Add passwordless magic-link authentication and device management to the MD8 Cloud PHP server. Add the `md8_login_links` table and helpers, new `auth.php` actions `request` and `exchange`, the new `devices.php` endpoint and Node static checks.

## Context
- Stack: PHP 8.1+, MySQL/MariaDB, PDO. Working directory is the project root.
- No PHP binary is available locally. Tests run with Node 26: `node tests/cloud-auth.test.mjs`.
- Existing files: `server/api_bootstrap.php`, `server/auth.php`, `server/schema.sql`.
- Token format: HMAC-SHA256 token from `md8_token_issue()`; add an optional `dev` claim with the device id.
- Do not modify `server/admin.php`, the frontend (`src/`), or `src-tauri/` in this plan.
- Existing `auth.php` actions `status` and `login` must keep working.

## Files allowed
- create: `server/devices.php`
- create: `tests/cloud-auth.test.mjs`
- modify: `server/api_bootstrap.php`
- modify: `server/auth.php`
- modify: `server/schema.sql`

## Out of scope
- Admin console approval flow (next plan).
- Frontend application, Tauri, invitations page and email delivery configuration.

## Steps

### [x] Step 1 - Add md8_login_links table

- File: `server/schema.sql` (modify) and `server/api_bootstrap.php` (modify)
- Change: In `server/schema.sql`, append this SQL block at the end of the file:
```sql
CREATE TABLE IF NOT EXISTS md8_login_links (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id INT UNSIGNED NOT NULL,
  email VARCHAR(190) NOT NULL,
  token_hash CHAR(64) NOT NULL,
  code_hash CHAR(64) NOT NULL,
  purpose VARCHAR(16) NOT NULL DEFAULT 'login',
  device_id VARCHAR(120) NOT NULL DEFAULT '',
  device_label VARCHAR(190) NOT NULL DEFAULT '',
  created_at DATETIME NOT NULL,
  expires_at DATETIME NOT NULL,
  used_at DATETIME NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uniq_md8_login_token (token_hash),
  UNIQUE KEY uniq_md8_login_code (code_hash),
  KEY idx_md8_login_email (email),
  KEY idx_md8_login_expires (expires_at),
  CONSTRAINT fk_md8_login_links_user FOREIGN KEY (user_id) REFERENCES md8_users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
```
In `server/api_bootstrap.php`, find the end of the `md8_devices` table creation block. The exact lines there are `    );` followed by `    $pdo->exec(` which starts the `md8_invitations` block. Insert the following new PHP block on its own lines BETWEEN that `    );` line and the `    $pdo->exec(` line, without changing the existing `md8_invitations` block:
```php
    $pdo->exec(
        'CREATE TABLE IF NOT EXISTS md8_login_links (
            id INT UNSIGNED NOT NULL AUTO_INCREMENT,
            user_id INT UNSIGNED NOT NULL,
            email VARCHAR(190) NOT NULL,
            token_hash CHAR(64) NOT NULL,
            code_hash CHAR(64) NOT NULL,
            purpose VARCHAR(16) NOT NULL DEFAULT \'login\',
            device_id VARCHAR(120) NOT NULL DEFAULT \'\',
            device_label VARCHAR(190) NOT NULL DEFAULT \'\',
            created_at DATETIME NOT NULL,
            expires_at DATETIME NOT NULL,
            used_at DATETIME NULL,
            PRIMARY KEY (id),
            UNIQUE KEY uniq_md8_login_token (token_hash),
            UNIQUE KEY uniq_md8_login_code (code_hash),
            KEY idx_md8_login_email (email),
            KEY idx_md8_login_expires (expires_at),
            CONSTRAINT fk_md8_login_links_user FOREIGN KEY (user_id) REFERENCES md8_users (id) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci'
    );
```
- VERIFY: `Select-String -Path server\schema.sql -Pattern 'md8_login_links' | Select-Object -First 1 | ForEach-Object { 'schema=ok' }` -> expected: `schema=ok`

### [x] Step 2 - Create cloud-auth test runner

- File: `tests/cloud-auth.test.mjs` (create)
- Change: Create the file with this content:
```js
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => {
  const p = path.join(root, rel);
  return fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : '';
};
const bootstrap = read('server/api_bootstrap.php');
const auth = read('server/auth.php');
const devices = read('server/devices.php');
const schema = read('server/schema.sql');

let failures = 0;
const check = (name, ok) => { if (!ok) { failures += 1; console.log('FAIL ' + name); } };

const groups = {
  schema: () => {
    check('table login_links in bootstrap', bootstrap.includes('CREATE TABLE IF NOT EXISTS md8_login_links'));
    check('table login_links in schema', schema.includes('CREATE TABLE IF NOT EXISTS md8_login_links'));
  },
  helpers: () => {
    check('login link helpers', bootstrap.includes('function md8_create_login_link') && bootstrap.includes("hash('sha256', $token)") && bootstrap.includes("hash('sha256', $code)"));
    check('extract token helper', bootstrap.includes('function md8_extract_login_token') && bootstrap.includes('?&]token='));
    check('login email helper', bootstrap.includes('function md8_send_login_link_email') && bootstrap.includes('scribemd8://login?token='));
  },
  register: () => {
    check('register device helper', bootstrap.includes('function md8_register_device'));
  },
  consume: () => {
    check('consume login link', bootstrap.includes('function md8_consume_login_link') && bootstrap.includes('used_at IS NULL') && bootstrap.includes('expires_at > NOW()'));
  },
  token: () => {
    check('device token claim', bootstrap.includes("md8_token_issue(int $userId, string $email, string $deviceId = '')") && bootstrap.includes("$payload['dev']"));
    check('device revocation check', bootstrap.includes("$payload['dev']") && bootstrap.includes('Appareil revoque.') && bootstrap.includes('revoked_at IS NULL'));
  },
  request: () => {
    check('auth request action', auth.includes("action === 'request'") && auth.includes('md8_access_requests'));
    check('auth generic message', auth.includes('Demande en cours de validation par l'));
    const start = auth.indexOf("action === 'request'");
    const end = auth.indexOf("if ($action !== 'login')");
    const block = auth.slice(start, end > start ? end : undefined);
    check('auth request has no password', !block.includes('password'));
  },
  exchange: () => {
    check('auth exchange action', auth.includes("action === 'exchange'") && auth.includes('md8_consume_login_link') && auth.includes('md8_token_issue'));
  },
  devices: () => {
    check('devices actions', devices.includes("action === 'list'") && devices.includes("action === 'revoke'") && devices.includes("action === 'renew'") && devices.includes('md8_send_login_link_email'));
  }
};

const mode = process.argv[2] || 'all';
if (mode === 'all') {
  for (const key of Object.keys(groups)) groups[key]();
} else if (groups[mode]) {
  groups[mode]();
} else {
  console.log('unknown mode: ' + mode);
  process.exit(2);
}
if (failures > 0) {
  console.log('cloud-auth: ' + failures + ' FAILURE(S)');
  process.exit(1);
}
console.log('cloud-auth: OK');
```
- VERIFY: `node tests/cloud-auth.test.mjs schema` -> expected: `cloud-auth: OK`

### [x] Step 3 - Add login link creation and email helpers

- File: `server/api_bootstrap.php` (modify)
- Change: Insert the following three functions immediately before the line `function md8_empty_workspace(): array`:
```php
function md8_extract_login_token(string $value): string
{
    $value = trim($value);
    if ($value === '') {
        return '';
    }
    if (preg_match('/[?&]token=([^&#]+)/i', $value, $matches)) {
        return rawurldecode($matches[1]);
    }
    return $value;
}

function md8_create_login_link(PDO $pdo, int $userId, string $email, string $purpose = 'login', int $ttlSeconds = 900): array
{
    $token = bin2hex(random_bytes(32));
    $code = strtoupper(bin2hex(random_bytes(4)));
    $ttl = max(60, $ttlSeconds);
    $expiresAt = date('Y-m-d H:i:s', time() + $ttl);
    $stmt = $pdo->prepare('INSERT INTO md8_login_links (user_id, email, token_hash, code_hash, purpose, created_at, expires_at) VALUES (?, ?, ?, ?, ?, NOW(), ?)');
    $stmt->execute([$userId, $email, hash('sha256', $token), hash('sha256', $code), substr($purpose, 0, 16), $expiresAt]);
    return ['id' => (int) $pdo->lastInsertId(), 'token' => $token, 'code' => $code, 'expires_at' => $expiresAt, 'ttl' => $ttl];
}

function md8_send_login_link_email(string $to, string $name, string $token, string $code, int $ttlMinutes = 15): array
{
    $link = 'scribemd8://login?token=' . rawurlencode($token);
    $subject = 'ScribeMD 8 â€” votre lien de connexion';
    $body = "Bonjour" . ($name !== '' ? ' ' . $name : '') . ",\n\n"
        . "Voici votre lien de connexion unique pour ScribeMD 8 :\n"
        . $link . "\n\n"
        . "Code de secours (si l'application ne se lance pas) : " . $code . "\n\n"
        . "Ce lien est valable " . $ttlMinutes . " minutes et ne peut Ãªtre utilisÃ© qu'une seule fois.\n"
        . "Si vous n'Ãªtes pas Ã  l'origine de cette demande, ignorez ce message.\n";
    return md8_send_mail($to, $subject, $body);
}
```
- VERIFY: `node tests/cloud-auth.test.mjs helpers` -> expected: `cloud-auth: OK`

### [x] Step 4 - Add device registration helper

- File: `server/api_bootstrap.php` (modify)
- Change: Insert this function immediately before the line `function md8_empty_workspace(): array`:
```php
function md8_register_device(PDO $pdo, int $userId, string $deviceId, string $label = ''): bool
{
    $deviceId = trim($deviceId);
    if ($deviceId === '') {
        return false;
    }
    $deviceId = substr($deviceId, 0, 120);
    $label = substr(trim($label), 0, 190);
    $stmt = $pdo->prepare('SELECT id FROM md8_devices WHERE user_id = ? AND device_id = ? LIMIT 1');
    $stmt->execute([$userId, $deviceId]);
    $row = $stmt->fetch();
    if ($row) {
        if ($label !== '') {
            $upd = $pdo->prepare('UPDATE md8_devices SET revoked_at = NULL, last_seen = NOW(), label = ? WHERE id = ?');
            $upd->execute([$label, (int) $row['id']]);
        } else {
            $upd = $pdo->prepare('UPDATE md8_devices SET revoked_at = NULL, last_seen = NOW() WHERE id = ?');
            $upd->execute([(int) $row['id']]);
        }
        return true;
    }
    $ins = $pdo->prepare('INSERT INTO md8_devices (user_id, device_id, label, first_seen, last_seen, revoked_at) VALUES (?, ?, ?, NOW(), NOW(), NULL)');
    $ins->execute([$userId, $deviceId, $label]);
    return true;
}
```
- VERIFY: `node tests/cloud-auth.test.mjs register` -> expected: `cloud-auth: OK`

### [x] Step 5 - Add login link consumption helper

- File: `server/api_bootstrap.php` (modify)
- Change: Insert this function immediately before the line `function md8_empty_workspace(): array`:
```php
function md8_consume_login_link(PDO $pdo, string $tokenOrCode, string $deviceId, string $deviceLabel): array
{
    $raw = md8_extract_login_token($tokenOrCode);
    if ($raw === '') {
        throw new RuntimeException('Lien invalide ou expirÃ©.');
    }
    if (preg_match('/^[0-9A-Fa-f]{8}$/', $raw)) {
        $column = 'code_hash';
        $hash = hash('sha256', strtoupper($raw));
    } else {
        $column = 'token_hash';
        $hash = hash('sha256', $raw);
    }
    $stmt = $pdo->prepare("SELECT id, user_id FROM md8_login_links WHERE $column = ? AND used_at IS NULL AND expires_at > NOW() LIMIT 1");
    $stmt->execute([$hash]);
    $link = $stmt->fetch();
    if (!$link) {
        throw new RuntimeException('Lien invalide ou expirÃ©.');
    }
    $upd = $pdo->prepare('UPDATE md8_login_links SET used_at = NOW(), device_id = ?, device_label = ? WHERE id = ? AND used_at IS NULL');
    $upd->execute([substr($deviceId, 0, 120), substr($deviceLabel, 0, 190), (int) $link['id']]);
    if ($upd->rowCount() !== 1) {
        throw new RuntimeException('Lien invalide ou expirÃ©.');
    }
    $stmt = $pdo->prepare('SELECT id, email, role, quota_bytes FROM md8_users WHERE id = ? LIMIT 1');
    $stmt->execute([(int) $link['user_id']]);
    $user = $stmt->fetch();
    if (!$user) {
        throw new RuntimeException('Lien invalide ou expirÃ©.');
    }
    md8_register_device($pdo, (int) $user['id'], $deviceId, $deviceLabel);
    return [
        'id' => (int) $user['id'],
        'email' => (string) $user['email'],
        'role' => (string) ($user['role'] ?? 'user'),
        'quota_bytes' => (int) ($user['quota_bytes'] ?? 67108864),
    ];
}
```
- VERIFY: `node tests/cloud-auth.test.mjs consume` -> expected: `cloud-auth: OK`

### [x] Step 6 - Add device claim to tokens and check revocation

- File: `server/api_bootstrap.php` (modify)
- Change: Replace the entire `md8_token_issue` function with:
```php
function md8_token_issue(int $userId, string $email, string $deviceId = ''): string
{
    $now = time();
    $payload = [
        'uid' => $userId,
        'email' => $email,
        'iat' => $now,
        'exp' => $now + MD8_TOKEN_TTL,
        'n' => bin2hex(random_bytes(8)),
    ];
    if ($deviceId !== '') {
        $payload['dev'] = substr(trim($deviceId), 0, 120);
    }
    $body = md8_b64url_encode(json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
    $sig = hash_hmac('sha256', $body, md8_secret(), true);
    return $body . '.' . md8_b64url_encode($sig);
}
```
Replace the entire `md8_require_auth` function with:
```php
function md8_require_auth(): array
{
    $token = md8_bearer_token();
    if ($token === '') {
        md8_json_response(401, ['ok' => false, 'error' => 'Authentification requise.']);
    }
    $payload = md8_token_verify($token);
    if (!$payload) {
        md8_json_response(401, ['ok' => false, 'error' => 'Jeton invalide ou expire.']);
    }
    $pdo = md8_db();
    $stmt = $pdo->prepare('SELECT id, email, role, quota_bytes FROM md8_users WHERE id = ? LIMIT 1');
    $stmt->execute([(int) $payload['uid']]);
    $user = $stmt->fetch();
    if (!$user) {
        md8_json_response(401, ['ok' => false, 'error' => 'Compte introuvable.']);
    }
    $deviceId = (string) ($payload['dev'] ?? '');
    if ($deviceId !== '') {
        $deviceStmt = $pdo->prepare('SELECT id FROM md8_devices WHERE user_id = ? AND device_id = ? AND revoked_at IS NULL LIMIT 1');
        $deviceStmt->execute([(int) $user['id'], $deviceId]);
        if (!$deviceStmt->fetch()) {
            md8_json_response(401, ['ok' => false, 'error' => 'Appareil revoque.']);
        }
    }
    return [
        'id' => (int) $user['id'],
        'email' => (string) $user['email'],
        'role' => (string) ($user['role'] ?? 'user'),
        'quota_bytes' => (int) ($user['quota_bytes'] ?? 67108864),
        'device_id' => $deviceId,
    ];
}
```
- VERIFY: `node tests/cloud-auth.test.mjs token` -> expected: `cloud-auth: OK`

### [x] Step 7 - Add auth.php request action

- File: `server/auth.php` (modify)
- Change: Insert this block immediately after the closing brace of the `if ($action === 'status')` block and before the line `if ($action !== 'login') {`:
```php
if ($action === 'request') {
    $email = strtolower(trim((string) ($body['email'] ?? '')));
    $name = trim((string) ($body['name'] ?? ''));
    if ($email === '' || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
        md8_json_response(400, ['ok' => false, 'error' => 'E-mail invalide.']);
    }
    try {
        $pdo = md8_db();
        md8_migrate_schema($pdo);
        $ip = substr((string) ($_SERVER['REMOTE_ADDR'] ?? ''), 0, 45);
        $limit = $pdo->prepare('SELECT COUNT(*) FROM md8_access_requests WHERE ip = ? AND created_at >= DATE_SUB(NOW(), INTERVAL 1 HOUR)');
        $limit->execute([$ip]);
        if ((int) $limit->fetchColumn() >= 5) {
            md8_json_response(429, ['ok' => false, 'error' => 'Trop de demandes. RÃ©essayez plus tard.']);
        }
        $dup = $pdo->prepare("SELECT COUNT(*) FROM md8_access_requests WHERE email = ? AND status = 'pending' AND created_at >= DATE_SUB(NOW(), INTERVAL 24 HOUR)");
        $dup->execute([$email]);
        if ((int) $dup->fetchColumn() === 0) {
            $stmt = $pdo->prepare('INSERT INTO md8_access_requests (name, email, message, status, ip, created_at) VALUES (?, ?, ?, \'pending\', ?, NOW())');
            $stmt->execute([substr($name, 0, 120), $email, 'Demande de lien de connexion depuis l\'application', $ip]);
            md8_audit($pdo, $email, 'access.request', 'request:' . (int) $pdo->lastInsertId(), 'login_link');
        }
        md8_json_response(200, ['ok' => true, 'state' => 'pending', 'message' => 'Demande en cours de validation par l\'administrateur.']);
    } catch (Throwable $e) {
        error_log('MD8 auth request error: ' . $e->getMessage());
        md8_json_response(500, ['ok' => false, 'error' => 'Service momentanÃ©ment indisponible.']);
    }
}
```
- VERIFY: `node tests/cloud-auth.test.mjs request` -> expected: `cloud-auth: OK`

### [x] Step 8 - Add auth.php exchange action

- File: `server/auth.php` (modify)
- Change: Insert this block immediately after the closing brace of the new `if ($action === 'request')` block and before the line `if ($action !== 'login') {`:
```php
if ($action === 'exchange') {
    $deviceId = trim((string) ($body['deviceId'] ?? ''));
    $deviceLabel = trim((string) ($body['deviceLabel'] ?? ''));
    $value = trim((string) ($body['token'] ?? ($body['code'] ?? '')));
    if ($deviceId === '' || $value === '') {
        md8_json_response(400, ['ok' => false, 'error' => 'ParamÃ¨tres manquants.']);
    }
    try {
        $pdo = md8_db();
        md8_migrate_schema($pdo);
        try {
            $user = md8_consume_login_link($pdo, $value, $deviceId, $deviceLabel);
        } catch (RuntimeException $e) {
            md8_json_response(401, ['ok' => false, 'error' => 'Lien invalide ou expirÃ©.']);
        }
        $token = md8_token_issue((int) $user['id'], (string) $user['email'], $deviceId);
        md8_audit($pdo, (string) $user['email'], 'auth.link_exchange', 'device:' . $deviceId, 'label=' . $deviceLabel);
        md8_json_response(200, ['ok' => true, 'token' => $token, 'user' => ['id' => (int) $user['id'], 'email' => (string) $user['email']], 'deviceId' => $deviceId]);
    } catch (Throwable $e) {
        error_log('MD8 auth exchange error: ' . $e->getMessage());
        md8_json_response(500, ['ok' => false, 'error' => 'Erreur serveur.']);
    }
}
```
- VERIFY: `node tests/cloud-auth.test.mjs exchange` -> expected: `cloud-auth: OK`

### [x] Step 9 - Create devices.php endpoint

- File: `server/devices.php` (create)
- Change: Create the file with this complete content:
```php
<?php
declare(strict_types=1);
require __DIR__ . '/api_bootstrap.php';

md8_handle_preflight();
md8_require_method('POST');

$user = md8_require_auth();
$body = md8_read_json_body();
$action = (string) ($body['action'] ?? ($_GET['action'] ?? ''));
$userId = (int) $user['id'];
$currentDeviceId = (string) ($user['device_id'] ?? '');
$pdo = md8_db();

try {
    if ($action === 'list') {
        $stmt = $pdo->prepare('SELECT id, device_id, label, first_seen, last_seen FROM md8_devices WHERE user_id = ? AND revoked_at IS NULL ORDER BY last_seen DESC');
        $stmt->execute([$userId]);
        $devices = [];
        foreach ($stmt->fetchAll() as $row) {
            $devices[] = [
                'id' => (int) $row['id'],
                'device_id' => (string) $row['device_id'],
                'label' => (string) $row['label'],
                'first_seen' => (string) $row['first_seen'],
                'last_seen' => (string) $row['last_seen'],
                'current' => $currentDeviceId !== '' && hash_equals($currentDeviceId, (string) $row['device_id']),
            ];
        }
        md8_json_response(200, ['ok' => true, 'devices' => $devices]);
    }
    if ($action === 'revoke') {
        $id = (int) ($body['id'] ?? 0);
        if ($id <= 0) {
            md8_json_response(400, ['ok' => false, 'error' => 'Appareil inconnu.']);
        }
        $stmt = $pdo->prepare('UPDATE md8_devices SET revoked_at = NOW() WHERE id = ? AND user_id = ? AND revoked_at IS NULL');
        $stmt->execute([$id, $userId]);
        if ($stmt->rowCount() !== 1) {
            md8_json_response(404, ['ok' => false, 'error' => 'Appareil introuvable.']);
        }
        md8_audit($pdo, (string) $user['email'], 'device.revoke', 'device:' . $id);
        md8_json_response(200, ['ok' => true]);
    }
    if ($action === 'renew') {
        $id = (int) ($body['id'] ?? 0);
        if ($id <= 0) {
            md8_json_response(400, ['ok' => false, 'error' => 'Appareil inconnu.']);
        }
        $stmt = $pdo->prepare('SELECT id FROM md8_devices WHERE id = ? AND user_id = ? LIMIT 1');
        $stmt->execute([$id, $userId]);
        if (!$stmt->fetch()) {
            md8_json_response(404, ['ok' => false, 'error' => 'Appareil introuvable.']);
        }
        $upd = $pdo->prepare('UPDATE md8_devices SET revoked_at = NOW() WHERE id = ? AND user_id = ?');
        $upd->execute([$id, $userId]);
        $link = md8_create_login_link($pdo, $userId, (string) $user['email'], 'renew', 900);
        $mail = md8_send_login_link_email((string) $user['email'], '', $link['token'], $link['code'], 15);
        md8_audit($pdo, (string) $user['email'], 'device.renew', 'device:' . $id, 'mail=' . ($mail[0] ? 'ok' : 'fail'));
        md8_json_response(200, [
            'ok' => true,
            'mail_sent' => (bool) $mail[0],
            'message' => $mail[0] ? 'Appareil rÃ©voquÃ©. Un nouveau lien de connexion a Ã©tÃ© envoyÃ© par e-mail.' : 'Appareil rÃ©voquÃ©. Envoi de l\'e-mail impossible : ' . $mail[1],
        ]);
    }
    md8_json_response(400, ['ok' => false, 'error' => 'Action inconnue.']);
} catch (Throwable $e) {
    error_log('MD8 devices error: ' . $e->getMessage());
    md8_json_response(500, ['ok' => false, 'error' => 'Erreur serveur.']);
}
```
- VERIFY: `node tests/cloud-auth.test.mjs devices` -> expected: `cloud-auth: OK`

### [x] Step 10 - Run the full cloud-auth checks

- File: `tests/cloud-auth.test.mjs` (modify, no change needed) and no source change
- Change: No source change. Run the complete static check suite.
- VERIFY: `node tests/cloud-auth.test.mjs` -> expected: `cloud-auth: OK`

## Definition of done
- [ ] `md8_login_links` exists in `server/schema.sql` and `md8_install_schema()`.
- [ ] Link helpers generate/hash tokens, consume only once, and expire after 15 min.
- [ ] `md8_token_issue()` adds a `dev` claim and `md8_require_auth()` rejects revoked devices with `Appareil revoque.`.
- [ ] `auth.php` supports `request` and `exchange`, keeping `status` and `login`.
- [ ] `devices.php` supports `list`, `revoke`, `renew`.
- [ ] `node tests/cloud-auth.test.mjs` prints `cloud-auth: OK`.

## Blockers
(empty - the executor fills this section)
