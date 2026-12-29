# Plan 001 - Single-link login without password (api_bootstrap.php slice)

Status: TODO

## Goal
Add a unique-link login (no password) for MD8 Cloud (PHP 8.1+/MySQL, folder server/): new md8_login_links table and helpers in api_bootstrap.php (md8_create_login_link, md8_extract_login_token, md8_consume_login_link, md8_register_device, md8_send_login_link_email), dev claim in md8_token_issue, device revocation in md8_require_auth. Remaining: auth.php request/exchange, devices.php, admin.php approval/resend, tests/cloud-auth.test.mjs.

## Context
PHP 8.1+ with PDO/MySQL; node v26.15.1 for Node tests. Paths relative to repo root (C:\Users\USER\Documents\Default Project\MD8\v1). Node tests are run from the repo root (e.g. `node tests/cloud-auth.test.mjs`). All VERIFY commands are Windows (PowerShell) only. Style: declare(strict_types=1), md8_json_response(), md8_require_method(), prepared statements, md8_audit(). Quote existing code where a step modifies it.

## Files allowed
- modify: server/api_bootstrap.php, server/schema.sql, server/auth.php, server/admin.php
- create: server/devices.php, tests/cloud-auth.test.mjs

## Out of scope
Frontend (maquette/, src/, site/), Tauri (src-tauri/), health.php, sync.php, md8_review_api.php (must remain unchanged).

## Steps
### [ ] Step 1 - Add md8_login_links table
- File: server/api_bootstrap.php (modify), server/schema.sql (modify)
- Change: in server/api_bootstrap.php, inside md8_install_schema(), after the md8_devices exec block, insert:
```php
    $pdo->exec(
        'CREATE TABLE IF NOT EXISTS md8_login_links (
            id INT UNSIGNED NOT NULL AUTO_INCREMENT,
            user_id INT UNSIGNED NOT NULL,
            email VARCHAR(190) NOT NULL,
            token_hash CHAR(64) NOT NULL,
            code_hash CHAR(64) NOT NULL,
            purpose VARCHAR(40) NOT NULL DEFAULT \'login\',
            device_id VARCHAR(120) NULL,
            device_label VARCHAR(190) NULL,
            created_at DATETIME NOT NULL,
            expires_at DATETIME NOT NULL,
            used_at DATETIME NULL,
            PRIMARY KEY (id),
            UNIQUE KEY uniq_md8_login_token (token_hash),
            UNIQUE KEY uniq_md8_login_code (code_hash),
            CONSTRAINT fk_md8_login_links_user FOREIGN KEY (user_id) REFERENCES md8_users (id) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci'
    );
```
In server/schema.sql, after the md8_devices block, insert the same CREATE TABLE without the exec wrapper:
```sql
CREATE TABLE IF NOT EXISTS md8_login_links (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id INT UNSIGNED NOT NULL,
  email VARCHAR(190) NOT NULL,
  token_hash CHAR(64) NOT NULL,
  code_hash CHAR(64) NOT NULL,
  purpose VARCHAR(40) NOT NULL DEFAULT 'login',
  device_id VARCHAR(120) NULL,
  device_label VARCHAR(190) NULL,
  created_at DATETIME NOT NULL,
  expires_at DATETIME NOT NULL,
  used_at DATETIME NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uniq_md8_login_token (token_hash),
  UNIQUE KEY uniq_md8_login_code (code_hash),
  CONSTRAINT fk_md8_login_links_user FOREIGN KEY (user_id) REFERENCES md8_users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
```
- VERIFY: `Select-String -Path .\server\schema.sql -SimpleMatch -Pattern 'md8_login_links'` -> expected: line `CREATE TABLE IF NOT EXISTS md8_login_links (`

### [ ] Step 2 - md8_create_login_link() and md8_extract_login_token()
- File: server/api_bootstrap.php (modify)
- Change: insert after the md8_touch_device() function (before md8_empty_workspace()) the following two functions:
```php
function md8_create_login_link(int $userId, ?string $deviceId = null, ?string $deviceLabel = null, string $purpose = 'login'): array
{
    $pdo = md8_db();
    $stmt = $pdo->prepare('SELECT email FROM md8_users WHERE id = ? LIMIT 1');
    $stmt->execute([$userId]);
    $user = $stmt->fetch();
    if (!$user) {
        throw new RuntimeException('Utilisateur introuvable.');
    }
    $token = bin2hex(random_bytes(32));
    $code = strtoupper(bin2hex(random_bytes(4)));
    $devId = $deviceId !== null ? trim($deviceId) : null;
    $devLabel = $deviceLabel !== null ? trim($deviceLabel) : null;
    $expires = date('Y-m-d H:i:s', time() + 15 * 60);
    $ins = $pdo->prepare('INSERT INTO md8_login_links (user_id, email, token_hash, code_hash, purpose, device_id, device_label, created_at, expires_at, used_at) VALUES (?, ?, ?, ?, ?, ?, ?, NOW(), ?, NULL)');
    $ins->execute([$userId, (string) $user['email'], hash('sha256', $token), hash('sha256', $code), $purpose, $devId, $devLabel, $expires]);
    return ['token' => $token, 'code' => $code, 'link' => 'scribemd8://login?token=' . $token, 'email' => (string) $user['email']];
}

function md8_extract_login_token(string $uri): ?string
{
    if (!is_string($uri) || trim($uri) === '') {
        return null;
    }
    if (preg_match('/[?&]token=([^&#\s]+)/', $uri, $m)) {
        $token = rawurldecode($m[1]);
        return $token !== '' ? $token : null;
    }
    return null;
}
```
- VERIFY: `Select-String -Path .\server\api_bootstrap.php -SimpleMatch -Pattern 'md8_create_login_link'` -> expected: line `function md8_create_login_link(int $userId, ?string $deviceId = null, ?string $deviceLabel = null, string $purpose = 'login'): array`

### [ ] Step 3 - md8_register_device() and md8_link_user()
- File: server/api_bootstrap.php (modify)
- Change: insert after md8_extract_login_token() the following two functions:
```php
function md8_register_device(PDO $pdo, int $userId, string $deviceId, string $deviceLabel = ''): bool
{
    $deviceId = trim($deviceId);
    if ($deviceId === '') {
        return true;
    }
    $deviceId = substr($deviceId, 0, 120);
    $stmt = $pdo->prepare('SELECT id FROM md8_devices WHERE user_id = ? AND device_id = ? LIMIT 1');
    $stmt->execute([$userId, $deviceId]);
    $row = $stmt->fetch();
    if ($row) {
        $upd = $pdo->prepare('UPDATE md8_devices SET label = ?, last_seen = NOW(), revoked_at = NULL WHERE id = ?');
        $upd->execute([$deviceLabel, (int) $row['id']]);
        return true;
    }
    $ins = $pdo->prepare('INSERT INTO md8_devices (user_id, device_id, label, first_seen, last_seen, revoked_at) VALUES (?, ?, ?, NOW(), NOW(), NULL)');
    $ins->execute([$userId, $deviceId, $deviceLabel]);
    return true;
}

function md8_link_user(PDO $pdo, array $row, ?string $deviceId, ?string $deviceLabel): ?array
{
    $userId = (int) $row['user_id'];
    if ($deviceId !== null && trim((string) $deviceId) !== '') {
        md8_register_device($pdo, $userId, (string) $deviceId, (string) ($deviceLabel ?? ''));
    }
    $stmt = $pdo->prepare('SELECT id, email FROM md8_users WHERE id = ? LIMIT 1');
    $stmt->execute([$userId]);
    $user = $stmt->fetch();
    if (!$user) {
        return null;
    }
    return ['user' => ['id' => (int) $user['id'], 'email' => (string) $user['email']]];
}
```
- VERIFY: `Select-String -Path .\server\api_bootstrap.php -SimpleMatch -Pattern 'function md8_register_device'` -> expected: line `function md8_register_device(PDO $pdo, int $userId, string $deviceId, string $deviceLabel = ''): bool`

### [ ] Step 4 - md8_consume_login_link()
- File: server/api_bootstrap.php (modify)
- Change: insert after md8_link_user() the following function:
```php
function md8_consume_login_link(string $tokenOrCode, ?string $deviceId = null, ?string $deviceLabel = null): ?array
{
    $pdo = md8_db();
    $token = md8_extract_login_token($tokenOrCode) ?? $tokenOrCode;
    $hash = hash('sha256', $token);
    $stmt = $pdo->prepare('SELECT id, user_id, email, expires_at FROM md8_login_links WHERE token_hash = ? AND used_at IS NULL LIMIT 1');
    $stmt->execute([$hash]);
    $row = $stmt->fetch();
    if (!$row) {
        $stmt = $pdo->prepare('SELECT id, user_id, email, expires_at FROM md8_login_links WHERE code_hash = ? AND used_at IS NULL LIMIT 1');
        $stmt->execute([$hash]);
        $row = $stmt->fetch();
    }
    if (!$row || strtotime((string) $row['expires_at']) < time()) {
        return null;
    }
    $upd = $pdo->prepare('UPDATE md8_login_links SET used_at = NOW() WHERE id = ? AND used_at IS NULL');
    $upd->execute([(int) $row['id']]);
    if ($upd->rowCount() !== 1) {
        return null;
    }
    return md8_link_user($pdo, $row, $deviceId, $deviceLabel);
}
```
- VERIFY: `Select-String -Path .\server\api_bootstrap.php -SimpleMatch -Pattern 'function md8_consume_login_link'` -> expected: line `function md8_consume_login_link(string $tokenOrCode, ?string $deviceId = null, ?string $deviceLabel = null): ?array`

### [ ] Step 5 - md8_send_login_link_email(), md8_token_issue() dev claim, md8_require_auth() revocation check
- File: server/api_bootstrap.php (modify)
- Change: insert after md8_consume_login_link() the function md8_send_login_link_email():
```php
function md8_send_login_link_email(string $to, string $token, string $code, ?string $deviceId = null, ?string $deviceLabel = null, string $purpose = 'login'): array
{
    if (!filter_var($to, FILTER_VALIDATE_EMAIL)) {
        return [false, 'adresse e-mail invalide'];
    }
    $link = 'scribemd8://login?token=' . $token;
    $subject = 'ScribeMD 8 — lien de connexion';
    $body = "Bonjour,\n\n"
        . "Votre lien de connexion unique (valable 15 minutes) :\n"
        . $link . "\n"
        . "Code de secours (8 caracteres hex majuscules) : " . $code . "\n";
    return md8_send_mail($to, $subject, $body);
}
```
Then modify md8_token_issue(): change the signature line `function md8_token_issue(int $userId, string $email): string {` to `function md8_token_issue(int $userId, string $email, ?string $deviceId = null): string {`, and after the `$payload = [...]` assignment block (after its closing `];`), insert:
```php
    if ($deviceId !== null && trim($deviceId) !== '') {
        $payload['dev'] = trim($deviceId);
    }
```
Then in md8_require_auth(), before its final `    return [`, insert:
```php
    if (isset($payload['dev']) && is_string($payload['dev']) && $payload['dev'] !== '') {
        $stmt = $pdo->prepare('SELECT revoked_at FROM md8_devices WHERE user_id = ? AND device_id = ? LIMIT 1');
        $stmt->execute([(int) $payload['uid'], $payload['dev']]);
        $dev = $stmt->fetch();
        if ($dev && $dev['revoked_at'] !== null) {
            md8_json_response(401, ['ok' => false, 'error' => 'Appareil revoque.']);
        }
    }
```
- VERIFY: `Select-String -Path .\server\api_bootstrap.php -SimpleMatch -Pattern 'Appareil revoque.'` -> expected: line `            md8_json_response(401, ['ok' => false, 'error' => 'Appareil revoque.']);`

### [ ] Step 6 - auth.php action=request
- File: server/auth.php (modify)
- Change: insert after the `if ($action === 'status') {...}` block and before `if ($action !== 'login') {`:
```php
if ($action === 'request') {
    $email = strtolower(trim((string) ($body['email'] ?? '')));
    $name = trim((string) ($body['name'] ?? ''));
    if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
        md8_json_response(400, ['ok' => false, 'error' => 'E-mail invalide.']);
    }
    try {
        $pdo = md8_db();
        md8_migrate_schema($pdo);
        $ip = substr((string) ($_SERVER['REMOTE_ADDR'] ?? ''), 0, 45);
        $cnt = $pdo->prepare('SELECT COUNT(*) FROM md8_access_requests WHERE ip = ? AND created_at >= DATE_SUB(NOW(), INTERVAL 1 HOUR)');
        $cnt->execute([$ip]);
        if ((int) $cnt->fetchColumn() >= 5) {
            md8_json_response(429, ['ok' => false, 'error' => 'Trop de demandes. Réessayez plus tard.']);
        }
        $ins = $pdo->prepare('INSERT INTO md8_access_requests (name, email, message, status, ip, created_at) VALUES (?, ?, NULL, \'pending\', ?, NOW())');
        $ins->execute([substr($name, 0, 120), $email, $ip]);
        $id = (int) $pdo->lastInsertId();
        md8_audit($pdo, $email, 'access.request', 'request:' . $id, $name);
        md8_json_response(200, ['ok' => true, 'success' => true, 'message' => "Demande en cours de validation par l'administrateur."]);
    } catch (Throwable $e) {
        error_log('MD8 auth request error: ' . $e->getMessage());
        md8_json_response(500, ['ok' => false, 'error' => 'Erreur serveur.']);
    }
}
```
- VERIFY: `Select-String -Path .\server\auth.php -SimpleMatch -Pattern "action === 'request'"` -> expected: line `if ($action === 'request') {`

### [ ] Step 7 - auth.php action=exchange
- File: server/auth.php (modify)
- Change: insert after the action=request block inserted in Step 6:
```php
if ($action === 'exchange') {
    $token = (string) ($body['token'] ?? '');
    $code = (string) ($body['code'] ?? '');
    $deviceId = trim((string) ($body['deviceId'] ?? ''));
    $deviceLabel = trim((string) ($body['deviceLabel'] ?? ''));
    if ($deviceId === '') {
        md8_json_response(400, ['ok' => false, 'error' => 'deviceId manquant.']);
    }
    try {
        if ($token === '' && $code === '') {
            md8_json_response(400, ['ok' => false, 'error' => 'Token ou code manquant.']);
        }
        $link = md8_consume_login_link($token !== '' ? $token : $code, $deviceId, $deviceLabel);
        if (!$link || !isset($link['user'])) {
            md8_json_response(400, ['ok' => false, 'error' => 'Lien invalide ou deja utilise.']);
        }
        $user = $link['user'];
        $bearer = md8_token_issue((int) $user['id'], (string) $user['email'], $deviceId);
        md8_json_response(200, ['ok' => true, 'success' => true, 'token' => $bearer, 'user' => $user]);
    } catch (Throwable $e) {
        error_log('MD8 auth exchange error: ' . $e->getMessage());
        md8_json_response(500, ['ok' => false, 'error' => 'Erreur serveur.']);
    }
}
```
- VERIFY: `Select-String -Path .\server\auth.php -SimpleMatch -Pattern "action === 'exchange'"` -> expected: line `if ($action === 'exchange') {`

### [ ] Step 8 - devices.php part 1 (list)
- File: server/devices.php (create)
- Change: create server/devices.php with:
```php
<?php
declare(strict_types=1);
require __DIR__ . '/api_bootstrap.php';

md8_handle_preflight();
md8_require_method('POST');

$body = md8_read_json_body();
$action = (string) ($_GET['action'] ?? $body['action'] ?? 'list');

$user = md8_require_auth();
$pdo = md8_db();

if ($action === 'list') {
    $stmt = $pdo->prepare('SELECT device_id, label, first_seen, last_seen, revoked_at FROM md8_devices WHERE user_id = ? ORDER BY last_seen DESC');
    $stmt->execute([(int) $user['id']]);
    $devices = $stmt->fetchAll();
    md8_json_response(200, ['ok' => true, 'success' => true, 'auth' => 'token', 'user' => $user, 'devices' => $devices]);
}
```
- VERIFY: `Select-String -Path .\server\devices.php -SimpleMatch -Pattern "action === 'list'"` -> expected: line `if ($action === 'list') {`

### [ ] Step 9 - devices.php part 2 (revoke, renew)
- File: server/devices.php (modify)
- Change: append after the list block:
```php
if ($action === 'revoke') {
    $deviceId = trim((string) ($body['deviceId'] ?? ''));
    if ($deviceId === '') {
        md8_json_response(400, ['ok' => false, 'error' => 'deviceId manquant.']);
    }
    $stmt = $pdo->prepare('SELECT id FROM md8_devices WHERE user_id = ? AND device_id = ? LIMIT 1');
    $stmt->execute([(int) $user['id'], $deviceId]);
    if (!$stmt->fetch()) {
        md8_json_response(404, ['ok' => false, 'error' => 'Appareil inconnu.']);
    }
    $upd = $pdo->prepare('UPDATE md8_devices SET revoked_at = NOW() WHERE user_id = ? AND device_id = ?');
    $upd->execute([(int) $user['id'], $deviceId]);
    md8_audit($pdo, (string) $user['email'], 'device.revoke', 'device:' . $deviceId, $deviceId);
    md8_json_response(200, ['ok' => true, 'success' => true, 'revoked' => true, 'device' => $deviceId]);
}

if ($action === 'renew') {
    $deviceId = trim((string) ($body['deviceId'] ?? ''));
    $deviceLabel = trim((string) ($body['deviceLabel'] ?? ''));
    if ($deviceId === '') {
        md8_json_response(400, ['ok' => false, 'error' => 'deviceId manquant.']);
    }
    $upd = $pdo->prepare('UPDATE md8_devices SET revoked_at = NOW() WHERE user_id = ? AND device_id = ?');
    $upd->execute([(int) $user['id'], $deviceId]);
    $link = md8_create_login_link((int) $user['id'], $deviceId, $deviceLabel !== '' ? $deviceLabel : $deviceId);
    $mail = md8_send_login_link_email((string) $user['email'], (string) $link['token'], (string) $link['code']);
    md8_audit($pdo, (string) $user['email'], 'device.renew', 'device:' . $deviceId, 'login link regénéré');
    md8_json_response(200, ['ok' => true, 'success' => true, 'link' => $link['link'], 'token' => $link['token'], 'code' => $link['code'], 'email_sent' => $mail[0]]);
}

md8_json_response(400, ['ok' => false, 'error' => 'Action inconnue.']);
```
- VERIFY: `Select-String -Path .\server\devices.php -SimpleMatch -Pattern "action === 'revoke'"` -> expected: line `if ($action === 'revoke') {`

### [ ] Step 10 - admin.php approve_request: create account without password, generate and send link
- File: server/admin.php (modify)
- Change: replace the `} else {` block of the `approve_request` action (the block that creates an md8_invitations row and calls admin_send_invite_email) with:
```php
            } else {
                $email = strtolower(trim((string) $req['email']));
                $check = $pdo->prepare('SELECT id FROM md8_users WHERE email = ? LIMIT 1');
                $check->execute([$email]);
                $u = $check->fetch();
                if (!$u) {
                    $ins = $pdo->prepare('INSERT INTO md8_users (email, password_hash, role, quota_bytes, created_at, updated_at) VALUES (?, ?, \'user\', 67108864, NOW(), NOW())');
                    $ins->execute([$email, '']);
                    $u = ['id' => (int) $pdo->lastInsertId()];
                }
                $link = md8_create_login_link((int) $u['id']);
                $mail = md8_send_login_link_email($email, (string) $link['token'], (string) $link['code']);
                $upd = $pdo->prepare("UPDATE md8_access_requests SET status = 'approved', handled_by = ?, handled_at = NOW() WHERE id = ?");
                $upd->execute([$adminId, $id]);
                md8_audit($pdo, $actor, 'admin.request_approve', 'request:' . $id, $email . ' user:' . (int) $u['id'] . ' link:' . $link['token']);
                admin_flash('Demande approuvée. Compte créé sans mot de passe. Lien unique envoyé par e-mail : ' . $link['link'] . ($mail[0] ? ' — e-mail envoyé à ' . $email . '.' : ' — e-mail non envoyé : ' . $mail[1] . ' (configurez mail.local.php).'));
            }
```
- VERIFY: `Select-String -Path .\server\admin.php -SimpleMatch -Pattern "md8_create_login_link"` -> expected: line `$link = md8_create_login_link((int) $u['id']);`

### [ ] Step 11 - admin.php resend_invite_email regenerates the link
- File: server/admin.php (modify)
- Change: replace the `} elseif ($action === 'resend_invite_email') {...}` block with:
```php
        } elseif ($action === 'resend_invite_email') {
            $id = (int) ($_POST['id'] ?? 0);
            $stmt = $pdo->prepare('SELECT email FROM md8_access_requests WHERE id = ? AND status = \'approved\' LIMIT 1');
            $stmt->execute([$id]);
            $row = $stmt->fetch();
            if (!$row) {
                throw new RuntimeException('Demande inconnue ou non approuvée.');
            }
            $u = $pdo->prepare('SELECT id FROM md8_users WHERE email = ? LIMIT 1');
            $u->execute([(string) $row['email']]);
            $u = $u->fetch();
            if (!$u) {
                throw new RuntimeException('Compte introuvable pour cette demande.');
            }
            $link = md8_create_login_link((int) $u['id']);
            $mail = md8_send_login_link_email((string) $row['email'], (string) $link['token'], (string) $link['code']);
            md8_audit($pdo, $actor, 'admin.request_resend_link', 'request:' . $id, (string) $row['email']);
            admin_flash('Lien régénéré et e-mail renvoyé à ' . $row['email'] . '.' . ($mail[0] ? '' : ' E-mail non envoyé : ' . $mail[1] . '.'));
        }
```
- VERIFY: `Select-String -Path .\server\admin.php -SimpleMatch -Pattern 'admin.request_resend_link'` -> expected: line `md8_audit($pdo, $actor, 'admin.request_resend_link', 'request:' . $id, (string) $row['email']);`

### [ ] Step 12 - tests/cloud-auth.test.mjs
- File: tests/cloud-auth.test.mjs (create)
- Change: create tests/cloud-auth.test.mjs with the following complete code:
```js
// cloud-auth: invariants du lien unique sans mot de passe (node, sans PHP).
import { readFileSync } from 'node:fs';
let failures = 0;
let total = 0;
function check(name, cond) { total += 1; if (!cond) { failures += 1; console.log('FAIL ' + name); } }
function src(p) { return readFileSync(p, 'utf8'); }
const boot = src('server/api_bootstrap.php');
const auth = src('server/auth.php');
const admin = src('server/admin.php');
const devices = src('server/devices.php');
const schema = src('server/schema.sql');
const health = src('server/health.php');
const sync = src('server/sync.php');
const review = src('server/md8_review_api.php');
check('table api_bootstrap', boot.includes('CREATE TABLE IF NOT EXISTS md8_login_links') && boot.includes('token_hash') && boot.includes('code_hash') && boot.includes('purpose') && boot.includes('device_id') && boot.includes('device_label') && boot.includes('created_at') && boot.includes('expires_at') && boot.includes('used_at'));
check('table schema.sql', schema.includes('CREATE TABLE IF NOT EXISTS md8_login_links'));
for (const f of ['md8_create_login_link','md8_extract_login_token','md8_consume_login_link','md8_register_device','md8_send_login_link_email']) check('fonction ' + f, new RegExp('function ' + f + '\\s*\\(').test(boot));
check('token 64 hex', boot.includes('bin2hex(random_bytes(32))'));
check('code 8 hex majuscule', boot.includes('strtoupper(bin2hex(random_bytes(4)))'));
check('sha256 token', boot.includes("hash('sha256', $token)"));
check('sha256 code', boot.includes("hash('sha256', $code)"));
check('link scheme scribemd8', boot.includes('scribemd8://login?token='));
check('extract token query', boot.includes('[?&]token='));
check('claim dev token_issue', boot.includes('?string $deviceId = null') && boot.includes("['dev']"));
check('revocation message', boot.includes("'Appareil revoque.'"));
check('auth request action', auth.includes("action === 'request'"));
check('auth exchange action', auth.includes("action === 'exchange'"));
check('auth rate limit', auth.includes('>= 5') && auth.includes('DATE_SUB(NOW(), INTERVAL 1 HOUR)'));
check('auth generic response', auth.includes('Demande en cours de validation'));
check('devices list', devices.includes("action === 'list'"));
check('devices revoke', devices.includes("action === 'revoke'"));
check('devices renew', devices.includes("action === 'renew'"));
check('admin create link', admin.includes('md8_create_login_link') && admin.includes('md8_send_login_link_email'));
check('admin no password', admin.includes("VALUES (?, ?, \\'user\\', 67108864, NOW(), NOW())") && admin.includes("[$email, '']"));
check('admin resend regenerates', admin.includes('md8_create_login_link'));
check('health intact', health.includes('md8_json_response') && health.includes('md8_db()'));
check('sync intact', sync.includes('md8_touch_device') && sync.includes('Appareil revoque.'));
check('review intact', review.includes('rev_api_base_url') && review.includes('md8_review_comments'));
if (failures > 0) {
  console.log('cloud-auth: KO (' + failures + ' FAIL / ' + total + ')');
  process.exitCode = 1;
} else {
  console.log('cloud-auth: OK (' + total + ' controles)');
}
```
- VERIFY: `node tests/cloud-auth.test.mjs` -> expected: `cloud-auth: OK (N controles)` with N = total check count and no FAIL line.

## Definition of done
- md8_login_links table exists in server/api_bootstrap.php and server/schema.sql with columns user_id, email, token_hash, code_hash, purpose, device_id, device_label, created_at, expires_at, used_at.
- md8_create_login_link (token 64 hex, code 8 uppercase hex, sha256 hashes, TTL 15 min) and md8_extract_login_token (scribemd8://login?token=... and https://...?token=...) exist; md8_consume_login_link enforces unique use and 15 min TTL, registers the device and returns the user; md8_register_device and md8_send_login_link_email exist.
- md8_token_issue has the dev claim when deviceId is given; md8_require_auth returns 401 'Appareil revoque.' for a revoked device.
- auth.php handles action=request (email, optional name, rate limit 5/h/IP, generic "Demande en cours de validation par l'administrateur" response) and action=exchange (token or code, deviceId, deviceLabel, unique use 15 min, returns the jeton); status and login preserved.
- server/devices.php created (Bearer) with list, revoke, renew (renew revokes and sends a new link by e-mail).
- admin.php approval creates the account without password if needed, generates a unique link and sends it by e-mail; resend regenerates the link.
- tests/cloud-auth.test.mjs passes with output containing `cloud-auth: OK`.
- health.php, sync.php, md8_review_api.php unchanged.

## Blockers
(empty)
