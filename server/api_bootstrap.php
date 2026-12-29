<?php
declare(strict_types=1);

/**
 * ScribeMD 8 - socle de l'API cloud (PHP + MySQL).
 * Contrat utilise par src/js/cloud.js :
 *   GET  /health.php
 *   POST /auth.php?action=login
 *   POST /sync.php?action=pull|push
 */

const MD8_API_VERSION = '8.0';
const MD8_SCHEMA_VERSION = 2;
const MD8_TOKEN_TTL = 90 * 86400;
const MD8_MAX_WORKSPACE_BYTES = 64 * 1024 * 1024;

function md8_load_local_config(string $name): array
{
    $path = __DIR__ . '/' . $name . '.local.php';
    if (!is_file($path)) {
        return [];
    }
    $data = require $path;
    return is_array($data) ? $data : [];
}

function md8_db(): PDO
{
    static $pdo = null;
    if ($pdo instanceof PDO) {
        return $pdo;
    }
    $cfg = md8_load_local_config('db');
    $host = (string) ($cfg['host'] ?? getenv('MD8_DB_HOST') ?: '127.0.0.1');
    $port = (string) ($cfg['port'] ?? getenv('MD8_DB_PORT') ?: '3306');
    $name = (string) ($cfg['name'] ?? getenv('MD8_DB_NAME') ?: '');
    $user = (string) ($cfg['user'] ?? getenv('MD8_DB_USER') ?: '');
    $pass = (string) ($cfg['pass'] ?? getenv('MD8_DB_PASS') ?: '');
    if ($name === '' || $user === '') {
        throw new RuntimeException('Base de donnees non configuree (db.local.php).');
    }
    $dsn = 'mysql:host=' . $host . ';port=' . $port . ';dbname=' . $name . ';charset=utf8mb4';
    try {
        $pdo = new PDO($dsn, $user, $pass, [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false,
        ]);
    } catch (Throwable $e) {
        error_log('MD8 DB error: ' . $e->getMessage());
        throw new RuntimeException('Connexion MySQL impossible.');
    }
    return $pdo;
}

function md8_secret(): string
{
    $cfg = md8_load_local_config('secrets');
    $secret = (string) ($cfg['secret'] ?? getenv('MD8_SECRET') ?: '');
    if (strlen($secret) < 32) {
        throw new RuntimeException('Secret serveur manquant ou trop court (secrets.local.php).');
    }
    return $secret;
}

function md8_instance_name(): string
{
    $cfg = md8_load_local_config('instance');
    $name = (string) ($cfg['name'] ?? getenv('MD8_INSTANCE') ?: 'MD8-CLOUD');
    return $name !== '' ? $name : 'MD8-CLOUD';
}

function md8_allowed_origins(): array
{
    $cfg = md8_load_local_config('cors');
    $origins = $cfg['origins'] ?? null;
    if (is_array($origins) && count($origins) > 0) {
        return array_values(array_map('strval', $origins));
    }
    return ['*'];
}

function md8_apply_cors(): void
{
    $origin = (string) ($_SERVER['HTTP_ORIGIN'] ?? '');
    $allowed = md8_allowed_origins();
    if (in_array('*', $allowed, true)) {
        header('Access-Control-Allow-Origin: *');
    } elseif ($origin !== '' && in_array($origin, $allowed, true)) {
        header('Access-Control-Allow-Origin: ' . $origin);
        header('Vary: Origin');
    }
    header('Access-Control-Allow-Headers: Authorization, Content-Type, Accept');
    header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
    header('Access-Control-Max-Age: 600');
}

function md8_handle_preflight(): void
{
    md8_apply_cors();
    if (($_SERVER['REQUEST_METHOD'] ?? '') === 'OPTIONS') {
        http_response_code(204);
        exit;
    }
}

function md8_json_response(int $status, array $payload): never
{
    md8_apply_cors();
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    header('X-Content-Type-Options: nosniff');
    echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function md8_require_method(string $method): void
{
    $actual = strtoupper((string) ($_SERVER['REQUEST_METHOD'] ?? 'GET'));
    if ($actual !== $method) {
        header('Allow: ' . $method . ', OPTIONS');
        md8_json_response(405, ['ok' => false, 'error' => 'Methode non autorisee.']);
    }
}

function md8_read_json_body(): array
{
    $raw = file_get_contents('php://input');
    if ($raw === false || trim($raw) === '') {
        return [];
    }
    $data = json_decode($raw, true);
    if (!is_array($data)) {
        md8_json_response(400, ['ok' => false, 'error' => 'Corps JSON invalide.']);
    }
    return $data;
}

function md8_b64url_encode(string $data): string
{
    return rtrim(strtr(base64_encode($data), '+/', '-_'), '=');
}

function md8_b64url_decode(string $data): string|false
{
    $pad = strlen($data) % 4;
    if ($pad > 0) {
        $data .= str_repeat('=', 4 - $pad);
    }
    return base64_decode(strtr($data, '-_', '+/'), true);
}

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

function md8_bearer_token(): string
{
    $header = (string) ($_SERVER['HTTP_AUTHORIZATION'] ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? '');
    if ($header === '' && function_exists('getallheaders')) {
        $headers = getallheaders();
        if (is_array($headers)) {
            foreach ($headers as $key => $value) {
                if (strcasecmp((string) $key, 'Authorization') === 0) {
                    $header = (string) $value;
                    break;
                }
            }
        }
    }
    if (preg_match('/^\s*Bearer\s+(\S+)\s*$/i', $header, $m)) {
        return $m[1];
    }
    return '';
}

function md8_token_verify(string $token): ?array
{
    $parts = explode('.', $token);
    if (count($parts) !== 2) {
        return null;
    }
    [$body, $sigEncoded] = $parts;
    $expected = md8_b64url_encode(hash_hmac('sha256', $body, md8_secret(), true));
    if (!hash_equals($expected, $sigEncoded)) {
        return null;
    }
    $json = md8_b64url_decode($body);
    if ($json === false) {
        return null;
    }
    $payload = json_decode($json, true);
    if (!is_array($payload) || !isset($payload['uid'], $payload['exp'])) {
        return null;
    }
    if ((int) $payload['exp'] < time()) {
        return null;
    }
    return $payload;
}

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

function md8_install_schema(PDO $pdo): void
{
    $pdo->exec(
        'CREATE TABLE IF NOT EXISTS md8_users (
            id INT UNSIGNED NOT NULL AUTO_INCREMENT,
            email VARCHAR(190) NOT NULL,
            password_hash VARCHAR(255) NOT NULL,
            role ENUM(\'admin\',\'user\') NOT NULL DEFAULT \'user\',
            quota_bytes BIGINT UNSIGNED NOT NULL DEFAULT 67108864,
            created_at DATETIME NOT NULL,
            updated_at DATETIME NOT NULL,
            PRIMARY KEY (id),
            UNIQUE KEY uniq_md8_users_email (email)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci'
    );
    $pdo->exec(
        'CREATE TABLE IF NOT EXISTS md8_workspaces (
            user_id INT UNSIGNED NOT NULL,
            revision BIGINT UNSIGNED NOT NULL DEFAULT 0,
            data LONGTEXT NULL,
            updated_at DATETIME NOT NULL,
            PRIMARY KEY (user_id),
            CONSTRAINT fk_md8_workspaces_user FOREIGN KEY (user_id) REFERENCES md8_users (id) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci'
    );
    $pdo->exec(
        'CREATE TABLE IF NOT EXISTS md8_devices (
            id INT UNSIGNED NOT NULL AUTO_INCREMENT,
            user_id INT UNSIGNED NOT NULL,
            device_id VARCHAR(120) NOT NULL,
            label VARCHAR(190) NOT NULL DEFAULT \'\',
            first_seen DATETIME NOT NULL,
            last_seen DATETIME NOT NULL,
            revoked_at DATETIME NULL,
            PRIMARY KEY (id),
            UNIQUE KEY uniq_md8_device (user_id, device_id),
            CONSTRAINT fk_md8_devices_user FOREIGN KEY (user_id) REFERENCES md8_users (id) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci'
    );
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
    $pdo->exec(
        'CREATE TABLE IF NOT EXISTS md8_invitations (
            id INT UNSIGNED NOT NULL AUTO_INCREMENT,
            code VARCHAR(96) NOT NULL,
            email VARCHAR(190) NULL,
            note VARCHAR(255) NOT NULL DEFAULT \'\',
            created_by INT UNSIGNED NULL,
            created_at DATETIME NOT NULL,
            expires_at DATETIME NULL,
            used_at DATETIME NULL,
            used_by INT UNSIGNED NULL,
            PRIMARY KEY (id),
            UNIQUE KEY uniq_md8_invitation_code (code)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci'
    );
    $pdo->exec(
        'CREATE TABLE IF NOT EXISTS md8_audit_log (
            id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
            actor VARCHAR(190) NOT NULL DEFAULT \'\',
            action VARCHAR(80) NOT NULL,
            target VARCHAR(255) NOT NULL DEFAULT \'\',
            details TEXT NULL,
            ip VARCHAR(45) NOT NULL DEFAULT \'\',
            created_at DATETIME NOT NULL,
            PRIMARY KEY (id),
            KEY idx_md8_audit_created (created_at)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci'
    );
    $pdo->exec(
        'CREATE TABLE IF NOT EXISTS md8_access_requests (
            id INT UNSIGNED NOT NULL AUTO_INCREMENT,
            name VARCHAR(120) NOT NULL DEFAULT \'\',
            email VARCHAR(190) NOT NULL,
            message TEXT NULL,
            status ENUM(\'pending\',\'approved\',\'rejected\') NOT NULL DEFAULT \'pending\',
            ip VARCHAR(45) NOT NULL DEFAULT \'\',
            created_at DATETIME NOT NULL,
            handled_by INT UNSIGNED NULL,
            handled_at DATETIME NULL,
            invite_id INT UNSIGNED NULL,
            PRIMARY KEY (id),
            KEY idx_md8_requests_status (status, created_at)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci'
    );
    $pdo->exec(
        'CREATE TABLE IF NOT EXISTS md8_reviews (
            id INT UNSIGNED NOT NULL AUTO_INCREMENT,
            token VARCHAR(64) NOT NULL,
            user_id INT UNSIGNED NOT NULL,
            doc_id VARCHAR(120) NOT NULL DEFAULT \'\',
            title VARCHAR(255) NOT NULL DEFAULT \'\',
            markdown LONGTEXT NULL,
            images LONGTEXT NULL,
            reviewer VARCHAR(120) NOT NULL DEFAULT \'\',
            created_at DATETIME NOT NULL,
            expires_at DATETIME NULL,
            closed_at DATETIME NULL,
            PRIMARY KEY (id),
            UNIQUE KEY uniq_md8_review_token (token),
            KEY idx_md8_review_user (user_id),
            CONSTRAINT fk_md8_reviews_user FOREIGN KEY (user_id) REFERENCES md8_users (id) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci'
    );
    $pdo->exec(
        'CREATE TABLE IF NOT EXISTS md8_review_comments (
            id INT UNSIGNED NOT NULL AUTO_INCREMENT,
            review_id INT UNSIGNED NOT NULL,
            author VARCHAR(120) NOT NULL DEFAULT \'\',
            quote TEXT NULL,
            message TEXT NOT NULL,
            proposal TEXT NULL,
            resolved TINYINT(1) NOT NULL DEFAULT 0,
            created_at DATETIME NOT NULL,
            PRIMARY KEY (id),
            KEY idx_md8_review_comments_review (review_id, created_at),
            CONSTRAINT fk_md8_review_comments_review FOREIGN KEY (review_id) REFERENCES md8_reviews (id) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci'
    );
    $pdo->exec(
        'CREATE TABLE IF NOT EXISTS md8_releases (
            id INT UNSIGNED NOT NULL AUTO_INCREMENT,
            version VARCHAR(40) NOT NULL,
            build VARCHAR(60) NOT NULL DEFAULT \'\',
            notes TEXT NULL,
            download_url VARCHAR(500) NOT NULL DEFAULT \'\',
            schema_version INT UNSIGNED NOT NULL DEFAULT 1,
            active TINYINT(1) NOT NULL DEFAULT 0,
            created_by INT UNSIGNED NULL,
            created_at DATETIME NOT NULL,
            activated_at DATETIME NULL,
            PRIMARY KEY (id),
            KEY idx_md8_release_active (active)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci'
    );
}

function md8_column_exists(PDO $pdo, string $table, string $column): bool
{
    $stmt = $pdo->prepare('SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?');
    $stmt->execute([$table, $column]);
    return (int) $stmt->fetchColumn() > 0;
}

function md8_migrate_schema(PDO $pdo): void
{
    md8_install_schema($pdo);
    if (!md8_column_exists($pdo, 'md8_users', 'role')) {
        $pdo->exec("ALTER TABLE md8_users ADD COLUMN role ENUM('admin','user') NOT NULL DEFAULT 'user' AFTER password_hash");
        // Le premier compte existant devient administrateur pour pouvoir ouvrir la console.
        $pdo->exec("UPDATE md8_users SET role = 'admin' WHERE id = (SELECT id FROM (SELECT MIN(id) AS id FROM md8_users) AS first_user)");
    }
    if (!md8_column_exists($pdo, 'md8_users', 'quota_bytes')) {
        $pdo->exec('ALTER TABLE md8_users ADD COLUMN quota_bytes BIGINT UNSIGNED NOT NULL DEFAULT 67108864 AFTER role');
    }
}

function md8_audit(PDO $pdo, string $actor, string $action, string $target = '', string $details = ''): void
{
    try {
        $stmt = $pdo->prepare('INSERT INTO md8_audit_log (actor, action, target, details, ip, created_at) VALUES (?, ?, ?, ?, ?, NOW())');
        $stmt->execute([
            substr($actor, 0, 190),
            substr($action, 0, 80),
            substr($target, 0, 255),
            $details !== '' ? $details : null,
            substr((string) ($_SERVER['REMOTE_ADDR'] ?? ''), 0, 45),
        ]);
    } catch (Throwable $e) {
        error_log('MD8 audit error: ' . $e->getMessage());
    }
}

/**
 * Enregistre l'appareil qui synchronise et indique s'il est autorise.
 * Retourne false si l'appareil a ete revoque par l'administration.
 */
function md8_touch_device(PDO $pdo, int $userId, string $deviceId): bool
{
    $deviceId = trim($deviceId);
    if ($deviceId === '') {
        return true;
    }
    $deviceId = substr($deviceId, 0, 120);
    $stmt = $pdo->prepare('SELECT id, revoked_at FROM md8_devices WHERE user_id = ? AND device_id = ? LIMIT 1');
    $stmt->execute([$userId, $deviceId]);
    $row = $stmt->fetch();
    if ($row) {
        if ($row['revoked_at'] !== null) {
            return false;
        }
        $upd = $pdo->prepare('UPDATE md8_devices SET last_seen = NOW() WHERE id = ?');
        $upd->execute([(int) $row['id']]);
        return true;
    }
    $ins = $pdo->prepare('INSERT INTO md8_devices (user_id, device_id, label, first_seen, last_seen, revoked_at) VALUES (?, ?, \'\', NOW(), NOW(), NULL)');
    $ins->execute([$userId, $deviceId]);
    return true;
}

function md8_consume_login_link(PDO $pdo, string $tokenOrCode, string $deviceId, string $deviceLabel): array
{
    $raw = md8_extract_login_token($tokenOrCode);
    if ($raw === '') {
        throw new RuntimeException('Lien invalide ou expire.');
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
        throw new RuntimeException('Lien invalide ou expire.');
    }
    $upd = $pdo->prepare('UPDATE md8_login_links SET used_at = NOW(), device_id = ?, device_label = ? WHERE id = ? AND used_at IS NULL');
    $upd->execute([substr($deviceId, 0, 120), substr($deviceLabel, 0, 190), (int) $link['id']]);
    if ($upd->rowCount() !== 1) {
        throw new RuntimeException('Lien invalide ou expire.');
    }
    $stmt = $pdo->prepare('SELECT id, email, role, quota_bytes FROM md8_users WHERE id = ? LIMIT 1');
    $stmt->execute([(int) $link['user_id']]);
    $user = $stmt->fetch();
    if (!$user) {
        throw new RuntimeException('Lien invalide ou expire.');
    }
    md8_register_device($pdo, (int) $user['id'], $deviceId, $deviceLabel);
    return [
        'id' => (int) $user['id'],
        'email' => (string) $user['email'],
        'role' => (string) ($user['role'] ?? 'user'),
        'quota_bytes' => (int) ($user['quota_bytes'] ?? 67108864),
    ];
}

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
    $ttl = (int) max(60, $ttlSeconds);
    $stmt = $pdo->prepare('INSERT INTO md8_login_links (user_id, email, token_hash, code_hash, purpose, created_at, expires_at) VALUES (?, ?, ?, ?, ?, NOW(), DATE_ADD(NOW(), INTERVAL ' . $ttl . ' SECOND))');
    $stmt->execute([$userId, $email, hash('sha256', $token), hash('sha256', $code), substr($purpose, 0, 16)]);
    $id = (int) $pdo->lastInsertId();
    $expiresStmt = $pdo->prepare('SELECT expires_at FROM md8_login_links WHERE id = ? LIMIT 1');
    $expiresStmt->execute([$id]);
    $expiresAt = (string) $expiresStmt->fetchColumn();
    return ['id' => $id, 'token' => $token, 'code' => $code, 'expires_at' => $expiresAt, 'ttl' => $ttl];
}

function md8_send_login_link_email(string $to, string $name, string $token, string $code, int $ttlMinutes = 15): array
{
    $link = 'scribemd8://login?token=' . rawurlencode($token);
    $subject = 'ScribeMD 8 — votre lien de connexion';
    $body = "Bonjour" . ($name !== '' ? ' ' . $name : '') . ",\n\n"
        . "Voici votre lien de connexion unique pour ScribeMD 8 :\n"
        . $link . "\n\n"
        . "Code de secours (si l'application ne se lance pas) : " . $code . "\n\n"
        . "Ce lien est valable " . $ttlMinutes . " minutes et ne peut être utilisé qu'une seule fois.\n"
        . "Si vous n'êtes pas à l'origine de cette demande, ignorez ce message.\n";
    return md8_send_mail($to, $subject, $body);
}

function md8_empty_workspace(): array
{
    return ['docs' => [], 'images' => [], 'files' => [], 'customFolders' => [], 'mediaFolders' => []];
}

function md8_normalize_workspace(mixed $data): array
{
    $out = md8_empty_workspace();
    if (!is_array($data)) {
        return $out;
    }
    foreach (['docs', 'images', 'files'] as $key) {
        if (!isset($data[$key]) || !is_array($data[$key])) {
            continue;
        }
        foreach ($data[$key] as $item) {
            if (is_array($item) && isset($item['id']) && is_string($item['id']) && $item['id'] !== '') {
                $out[$key][] = $item;
            }
        }
    }
    foreach (['customFolders', 'mediaFolders'] as $key) {
        if (!isset($data[$key]) || !is_array($data[$key])) {
            continue;
        }
        $seen = [];
        foreach ($data[$key] as $folder) {
            if (!is_string($folder)) {
                continue;
            }
            $clean = trim(preg_replace('#/+#', '/', str_replace('\\', '/', $folder)), '/ ');
            if ($clean !== '' && !isset($seen[$clean])) {
                $seen[$clean] = true;
                $out[$key][] = $clean;
            }
        }
    }
    return $out;
}

function md8_decode_workspace(mixed $raw): array
{
    if (!is_string($raw) || trim($raw) === '') {
        return md8_empty_workspace();
    }
    $decoded = json_decode($raw, true);
    if (!is_array($decoded)) {
        return md8_empty_workspace();
    }
    return md8_normalize_workspace($decoded);
}

function md8_ensure_secret_file(): string
{
    $path = __DIR__ . '/secrets.local.php';
    if (is_file($path)) {
        return $path;
    }
    $secret = bin2hex(random_bytes(32));
    $content = "<?php\n// Genere par install.php - ne pas versionner.\nreturn ['secret' => '" . $secret . "'];\n";
    if (file_put_contents($path, $content, LOCK_EX) === false) {
        throw new RuntimeException('Impossible d ecrire secrets.local.php.');
    }
    @chmod($path, 0600);
    return $path;
}

/**
 * Envoi d'un e-mail simple via la fonction mail() de PHP.
 * Configuration optionnelle dans mail.local.php :
 *   ['from' => 'no-reply@exemple.fr', 'from_name' => 'ScribeMD 8', 'reply_to' => 'admin@exemple.fr']
 * Retourne [succes, message].
 */
function md8_send_mail(string $to, string $subject, string $body): array
{
    if (!filter_var($to, FILTER_VALIDATE_EMAIL)) {
        return [false, 'adresse e-mail invalide'];
    }
    $cfg = md8_load_local_config('mail');
    $from = (string) ($cfg['from'] ?? getenv('MD8_MAIL_FROM') ?: ('no-reply@' . (string) ($_SERVER['HTTP_HOST'] ?? 'localhost')));
    $fromName = (string) ($cfg['from_name'] ?? 'ScribeMD 8');
    $replyTo = (string) ($cfg['reply_to'] ?? '');
    if (!filter_var($from, FILTER_VALIDATE_EMAIL)) {
        return [false, 'expediteur e-mail invalide (mail.local.php)'];
    }
    $encodedSubject = '=?UTF-8?B?' . base64_encode($subject) . '?=';
    $fromHeader = 'From: ' . (strlen($fromName) > 0 ? '=?UTF-8?B?' . base64_encode($fromName) . '?= ' : '') . '<' . $from . '>';
    $headers = [
        $fromHeader,
        'Content-Type: text/plain; charset=UTF-8',
        'Content-Transfer-Encoding: 8bit',
        'MIME-Version: 1.0',
    ];
    if ($replyTo !== '' && filter_var($replyTo, FILTER_VALIDATE_EMAIL)) {
        $headers[] = 'Reply-To: ' . $replyTo;
    }
    $ok = @mail($to, $encodedSubject, $body, implode("\r\n", $headers));
    return $ok ? [true, 'envoye a ' . $to] : [false, 'envoi mail() refuse par le serveur'];
}
