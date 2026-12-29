<?php
declare(strict_types=1);

// ScribeMD 8 - console d'administration du serveur cloud (PHP/MySQL).
// Authentification par session (compte role=admin), CSRF sur tous les formulaires.

$secure = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') || (($_SERVER['SERVER_PORT'] ?? '') === '443');
session_set_cookie_params([
    'lifetime' => 0,
    'path' => '/',
    'httponly' => true,
    'secure' => $secure,
    'samesite' => 'Lax',
]);
session_start();
require __DIR__ . '/api_bootstrap.php';

function h(mixed $value): string
{
    return htmlspecialchars((string) $value, ENT_QUOTES, 'UTF-8');
}

function fmt_bytes(int $bytes): string
{
    if ($bytes >= 1048576) {
        return number_format($bytes / 1048576, 1, ',', ' ') . ' Mo';
    }
    if ($bytes >= 1024) {
        return number_format($bytes / 1024, 1, ',', ' ') . ' Ko';
    }
    return $bytes . ' o';
}

function admin_csrf(): string
{
    if (empty($_SESSION['md8_admin_csrf'])) {
        $_SESSION['md8_admin_csrf'] = bin2hex(random_bytes(24));
    }
    return (string) $_SESSION['md8_admin_csrf'];
}

function admin_verify_csrf(): void
{
    $token = (string) ($_POST['csrf'] ?? $_GET['csrf'] ?? '');
    if ($token === '' || !hash_equals(admin_csrf(), $token)) {
        http_response_code(403);
        header('Content-Type: text/plain; charset=utf-8');
        echo 'Jeton CSRF invalide.';
        exit;
    }
}

function admin_flash(?string $message = null, string $type = 'ok'): ?array
{
    if ($message !== null) {
        $_SESSION['md8_flash'] = ['text' => $message, 'type' => $type];
        return null;
    }
    $flash = $_SESSION['md8_flash'] ?? null;
    unset($_SESSION['md8_flash']);
    return is_array($flash) ? $flash : null;
}

function admin_redirect(string $url = 'admin.php'): never
{
    header('Location: ' . $url);
    exit;
}

function base_url_dir(): string
{
    $https = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off');
    $scheme = $https ? 'https' : 'http';
    $host = (string) ($_SERVER['HTTP_HOST'] ?? 'localhost');
    $dir = rtrim(str_replace('\\', '/', dirname((string) ($_SERVER['SCRIPT_NAME'] ?? '/'))), '/');
    return $scheme . '://' . $host . $dir;
}

function admin_host_health(array $host): array
{
    if (!empty($host['self'])) {
        return [
            'name' => md8_instance_name(),
            'url' => 'local',
            'ok' => true,
            'version' => MD8_API_VERSION,
            'build' => '20261228-cloud',
            'db' => true,
            'error' => '',
        ];
    }
    $url = rtrim((string) ($host['url'] ?? ''), '/');
    $out = [
        'name' => (string) ($host['name'] ?? $url ?: 'Serveur'),
        'url' => $url,
        'ok' => false,
        'version' => '',
        'build' => '',
        'db' => false,
        'error' => '',
    ];
    if ($url === '') {
        $out['error'] = 'URL manquante';
        return $out;
    }
    $target = $url . '/health.php';
    $raw = false;
    $status = 0;
    if (function_exists('curl_init')) {
        $ch = curl_init($target);
        curl_setopt_array($ch, [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_CONNECTTIMEOUT => 3,
            CURLOPT_TIMEOUT => 4,
            CURLOPT_FOLLOWLOCATION => false,
            CURLOPT_SSL_VERIFYPEER => true,
            CURLOPT_SSL_VERIFYHOST => 2,
        ]);
        $raw = curl_exec($ch);
        $status = (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
        if ($raw === false) {
            $out['error'] = curl_error($ch) ?: 'Injoignable';
        }
        curl_close($ch);
    } else {
        $ctx = stream_context_create(['http' => ['timeout' => 4, 'ignore_errors' => true]]);
        $raw = @file_get_contents($target, false, $ctx);
        $status = $raw !== false ? 200 : 0;
        if ($raw === false) {
            $out['error'] = 'Injoignable';
        }
    }
    if ($raw !== false) {
        $data = json_decode((string) $raw, true);
        if (is_array($data)) {
            $out['ok'] = !empty($data['ok']) && $status === 200;
            $out['version'] = (string) ($data['version'] ?? '');
            $out['build'] = (string) ($data['build'] ?? '');
            $out['db'] = !empty($data['db']);
            if (!$out['ok'] && $out['error'] === '') {
                $out['error'] = 'HTTP ' . $status;
            }
        } elseif ($out['error'] === '') {
            $out['error'] = 'Réponse invalide (HTTP ' . $status . ')';
        }
    }
    return $out;
}

$pdo = null;
$setupError = '';
try {
    $pdo = md8_db();
    md8_migrate_schema($pdo);
} catch (Throwable $e) {
    $setupError = $e->getMessage();
}

$admin = null;
if ($pdo && !empty($_SESSION['md8_admin_id'])) {
    try {
        $stmt = $pdo->prepare('SELECT id, email, role FROM md8_users WHERE id = ? LIMIT 1');
        $stmt->execute([(int) $_SESSION['md8_admin_id']]);
        $row = $stmt->fetch();
        if ($row && ($row['role'] ?? '') === 'admin') {
            $admin = $row;
        } else {
            unset($_SESSION['md8_admin_id'], $_SESSION['md8_admin_email']);
        }
    } catch (Throwable $e) {
        unset($_SESSION['md8_admin_id'], $_SESSION['md8_admin_email']);
    }
}

// Connexion / deconnexion
if ($pdo && ($_SERVER['REQUEST_METHOD'] ?? '') === 'POST') {
    $postAction = (string) ($_POST['action'] ?? '');
    if ($postAction === 'login') {
        admin_verify_csrf();
        $email = strtolower(trim((string) ($_POST['email'] ?? '')));
        $password = (string) ($_POST['password'] ?? '');
        $stmt = $pdo->prepare('SELECT id, email, password_hash, role FROM md8_users WHERE email = ? LIMIT 1');
        $stmt->execute([$email]);
        $user = $stmt->fetch();
        if (!$user || !password_verify($password, (string) $user['password_hash']) || ($user['role'] ?? 'user') !== 'admin') {
            md8_audit($pdo, $email, 'admin.login_failed', $email);
            admin_flash('Connexion administrateur refusée (e-mail, mot de passe ou rôle).', 'error');
            admin_redirect();
        }
        session_regenerate_id(true);
        $_SESSION['md8_admin_id'] = (int) $user['id'];
        $_SESSION['md8_admin_email'] = (string) $user['email'];
        md8_audit($pdo, (string) $user['email'], 'admin.login', (string) $user['email']);
        admin_redirect();
    }
    if ($postAction === 'logout') {
        admin_verify_csrf();
        $actor = (string) ($admin['email'] ?? '');
        if ($actor !== '') {
            md8_audit($pdo, $actor, 'admin.logout', $actor);
        }
        $_SESSION = [];
        if (ini_get('session.use_cookies')) {
            $params = session_get_cookie_params();
            setcookie(session_name(), '', time() - 42000, $params['path'], $params['domain'], (bool) $params['secure'], (bool) $params['httponly']);
        }
        session_destroy();
        admin_redirect();
    }
}

// Page d'erreur de configuration
if (!$pdo) {
    http_response_code(500);
    ?>
<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Administration — configuration requise</title>
<style>body{font-family:system-ui,sans-serif;background:#f6f2ea;color:#24201a;display:flex;min-height:100vh;align-items:center;justify-content:center;margin:0;padding:20px}main{max-width:620px;background:#fff;border:1px solid #ded5c5;border-radius:14px;padding:24px}code{background:#f1ebdf;padding:2px 5px;border-radius:4px}</style></head>
<body><main><h1>Console d’administration indisponible</h1><p><?= h($setupError) ?></p><p>Configurez <code>db.local.php</code> puis lancez <code>php install.php &lt;email&gt; &lt;mot_de_passe&gt;</code>.</p></main></body></html>
    <?php
    exit;
}

// Page de connexion
if (!$admin) {
    $flash = admin_flash();
    $csrf = admin_csrf();
    ?>
<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Connexion — Administration ScribeMD 8</title>
<style>
*{box-sizing:border-box}body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#f3eee5;color:#24201a;font-family:system-ui,-apple-system,sans-serif;padding:20px}
.card{width:min(420px,100%);background:#fffdf8;border:1px solid #ddd4c4;border-radius:16px;padding:24px;box-shadow:0 22px 50px -28px rgba(35,27,17,.5)}
.kicker{margin:0 0 4px;font-size:11px;letter-spacing:.14em;text-transform:uppercase;color:#8a8072}h1{margin:0 0 6px;font-family:Georgia,serif;font-size:22px}.sub{margin:0 0 18px;font-size:12.5px;color:#6f665a}
label{display:block;font-size:11px;color:#6f665a;margin:10px 0 4px}input{width:100%;height:36px;border:1px solid #d9cfbf;border-radius:8px;padding:0 10px;font:inherit;background:#fff}
button{width:100%;height:38px;margin-top:16px;border:0;border-radius:9px;background:#9c4a2c;color:#fff;font:inherit;font-weight:650;cursor:pointer}
.flash{padding:9px 11px;border-radius:8px;font-size:12px;margin-bottom:10px}.flash.error{background:#fbe8e2;color:#8c3b20;border:1px solid #e6bfb2}
.foot{margin-top:14px;font-size:11px;color:#8a8072;text-align:center}
</style></head><body>
<form class="card" method="post" action="admin.php">
  <p class="kicker">ScribeMD 8 · Administration</p><h1>Console d’administration</h1>
  <p class="sub">Serveur <?= h(md8_instance_name()) ?> · API <?= h(MD8_API_VERSION) ?></p>
  <?php if ($flash): ?><div class="flash <?= h($flash['type']) ?>"><?= h($flash['text']) ?></div><?php endif; ?>
  <input type="hidden" name="action" value="login"><input type="hidden" name="csrf" value="<?= h($csrf) ?>">
  <label for="email">E-mail administrateur</label><input id="email" name="email" type="email" required autocomplete="username">
  <label for="password">Mot de passe</label><input id="password" name="password" type="password" required autocomplete="current-password">
  <button type="submit">Se connecter</button>
  <p class="foot">Réservé aux comptes ayant le rôle administrateur.</p>
</form>
</body></html>
    <?php
    exit;
}

function admin_send_invite_email(string $to, string $code, string $name): array
{
    $link = base_url_dir() . '/invite.php?code=' . $code;
    $server = base_url_dir();
    $subject = 'ScribeMD 8 — votre accès au serveur Bêta de test';
    $body = "Bonjour " . ($name !== '' ? $name : '') . ",\n\n"
        . "Votre demande d'accès au serveur Bêta ScribeMD 8 a été acceptée.\n\n"
        . "Pour connecter une nouvelle machine, ouvrez ce lien et choisissez votre mot de passe :\n"
        . $link . "\n\n"
        . "Adresse du serveur : " . $server . "\n"
        . "Dans ScribeMD 8 : Paramètres › Cloud ScribeMD, choisissez « Serveur Bêta test (OVH) », saisissez votre e-mail et votre mot de passe.\n\n"
        . "Ce lien est valable 14 jours.\n";
    return md8_send_mail($to, $subject, $body);
}

function admin_issue_login_link(PDO $pdo, string $email, string $name): array
{
    $email = strtolower(trim($email));
    if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
        throw new RuntimeException('Adresse e-mail invalide.');
    }
    $stmt = $pdo->prepare('SELECT id FROM md8_users WHERE email = ? LIMIT 1');
    $stmt->execute([$email]);
    $user = $stmt->fetch();
    if ($user) {
        $userId = (int) $user['id'];
    } else {
        $ins = $pdo->prepare('INSERT INTO md8_users (email, password_hash, role, quota_bytes, created_at, updated_at) VALUES (?, ?, \'user\', 67108864, NOW(), NOW())');
        $ins->execute([$email, password_hash(bin2hex(random_bytes(32)), PASSWORD_DEFAULT)]);
        $userId = (int) $pdo->lastInsertId();
    }
    $link = md8_create_login_link($pdo, $userId, $email, 'login', 900);
    $mail = md8_send_login_link_email($email, $name, $link['token'], $link['code'], 15);
    return ['link' => $link, 'mail' => $mail];
}

// Actions POST authentifiees
if (($_SERVER['REQUEST_METHOD'] ?? '') === 'POST') {
    admin_verify_csrf();
    $action = (string) ($_POST['action'] ?? '');
    $actor = (string) $admin['email'];
    $adminId = (int) $admin['id'];
    try {
        if ($action === 'create_user') {
            $email = strtolower(trim((string) ($_POST['email'] ?? '')));
            $password = (string) ($_POST['password'] ?? '');
            $role = (string) ($_POST['role'] ?? 'user') === 'admin' ? 'admin' : 'user';
            $quotaMb = max(1, min(2048, (int) ($_POST['quota_mb'] ?? 64)));
            if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
                throw new RuntimeException('E-mail invalide.');
            }
            if (strlen($password) < 10) {
                throw new RuntimeException('Le mot de passe doit contenir au moins 10 caractères.');
            }
            $stmt = $pdo->prepare('INSERT INTO md8_users (email, password_hash, role, quota_bytes, created_at, updated_at) VALUES (?, ?, ?, ?, NOW(), NOW())');
            $stmt->execute([$email, password_hash($password, PASSWORD_DEFAULT), $role, $quotaMb * 1048576]);
            $newId = (int) $pdo->lastInsertId();
            md8_audit($pdo, $actor, 'admin.user_create', 'user:' . $newId, $email . ' role=' . $role . ' quota=' . $quotaMb . 'Mo');
            admin_flash('Utilisateur créé : ' . $email . '.');
        } elseif ($action === 'update_user') {
            $id = (int) ($_POST['id'] ?? 0);
            $role = (string) ($_POST['role'] ?? 'user') === 'admin' ? 'admin' : 'user';
            $quotaMb = max(1, min(2048, (int) ($_POST['quota_mb'] ?? 64)));
            if ($id <= 0) {
                throw new RuntimeException('Utilisateur inconnu.');
            }
            if ($id === $adminId && $role !== 'admin') {
                throw new RuntimeException('Impossible de retirer votre propre rôle administrateur.');
            }
            $stmt = $pdo->prepare('UPDATE md8_users SET role = ?, quota_bytes = ?, updated_at = NOW() WHERE id = ?');
            $stmt->execute([$role, $quotaMb * 1048576, $id]);
            md8_audit($pdo, $actor, 'admin.user_update', 'user:' . $id, 'role=' . $role . ' quota=' . $quotaMb . 'Mo');
            admin_flash('Utilisateur mis à jour.');
        } elseif ($action === 'reset_password') {
            $id = (int) ($_POST['id'] ?? 0);
            $password = (string) ($_POST['password'] ?? '');
            if ($id <= 0) {
                throw new RuntimeException('Utilisateur inconnu.');
            }
            if (strlen($password) < 10) {
                throw new RuntimeException('Le mot de passe doit contenir au moins 10 caractères.');
            }
            $stmt = $pdo->prepare('UPDATE md8_users SET password_hash = ?, updated_at = NOW() WHERE id = ?');
            $stmt->execute([password_hash($password, PASSWORD_DEFAULT), $id]);
            md8_audit($pdo, $actor, 'admin.password_reset', 'user:' . $id);
            admin_flash('Mot de passe réinitialisé.');
        } elseif ($action === 'delete_user') {
            $id = (int) ($_POST['id'] ?? 0);
            if ($id === $adminId) {
                throw new RuntimeException('Impossible de supprimer votre propre compte.');
            }
            $stmt = $pdo->prepare('DELETE FROM md8_users WHERE id = ?');
            $stmt->execute([$id]);
            md8_audit($pdo, $actor, 'admin.user_delete', 'user:' . $id);
            admin_flash('Utilisateur supprimé.');
        } elseif ($action === 'create_invite') {
            $email = strtolower(trim((string) ($_POST['email'] ?? '')));
            $note = trim((string) ($_POST['note'] ?? ''));
            $days = max(1, min(90, (int) ($_POST['expires_days'] ?? 7)));
            if ($email !== '' && !filter_var($email, FILTER_VALIDATE_EMAIL)) {
                throw new RuntimeException('E-mail d’invitation invalide.');
            }
            $code = bin2hex(random_bytes(16));
            $expires = date('Y-m-d H:i:s', time() + $days * 86400);
            $stmt = $pdo->prepare('INSERT INTO md8_invitations (code, email, note, created_by, created_at, expires_at, used_at, used_by) VALUES (?, ?, ?, ?, NOW(), ?, NULL, NULL)');
            $stmt->execute([$code, $email !== '' ? $email : null, substr($note, 0, 255), $adminId, $expires]);
            md8_audit($pdo, $actor, 'admin.invite_create', $email !== '' ? $email : 'invitation', 'expire=' . $expires);
            $link = base_url_dir() . '/invite.php?code=' . $code;
            admin_flash('Invitation créée (' . $days . ' jours) : ' . $link);
        } elseif ($action === 'delete_invite') {
            $id = (int) ($_POST['id'] ?? 0);
            $stmt = $pdo->prepare('DELETE FROM md8_invitations WHERE id = ?');
            $stmt->execute([$id]);
            md8_audit($pdo, $actor, 'admin.invite_delete', 'invite:' . $id);
            admin_flash('Invitation supprimée.');
        } elseif ($action === 'revoke_device' || $action === 'restore_device') {
            $id = (int) ($_POST['id'] ?? 0);
            $revoke = $action === 'revoke_device';
            $stmt = $pdo->prepare('UPDATE md8_devices SET revoked_at = ' . ($revoke ? 'NOW()' : 'NULL') . ' WHERE id = ?');
            $stmt->execute([$id]);
            md8_audit($pdo, $actor, $revoke ? 'admin.device_revoke' : 'admin.device_restore', 'device:' . $id);
            admin_flash($revoke ? 'Appareil révoqué.' : 'Appareil réautorisé.');
        } elseif ($action === 'create_backup') {
            $dir = __DIR__ . '/backups';
            if (!is_dir($dir) && !mkdir($dir, 0775, true)) {
                throw new RuntimeException('Impossible de créer le dossier backups.');
            }
            $ht = $dir . '/.htaccess';
            if (!is_file($ht)) {
                file_put_contents($ht, "Require all denied\nDeny from all\n");
            }
            $users = $pdo->query('SELECT id, email, role, quota_bytes, created_at, updated_at FROM md8_users ORDER BY id')->fetchAll();
            $wsStmt = $pdo->query('SELECT user_id, revision, data, updated_at FROM md8_workspaces');
            $workspaces = [];
            foreach ($wsStmt->fetchAll() as $row) {
                $workspaces[(int) $row['user_id']] = [
                    'revision' => (int) $row['revision'],
                    'updated_at' => (string) $row['updated_at'],
                    'data' => md8_decode_workspace($row['data'] ?? null),
                ];
            }
            $payload = [
                'app' => 'ScribeMD 8',
                'type' => 'server-backup',
                'version' => 1,
                'created_at' => date('c'),
                'instance' => md8_instance_name(),
                'users' => $users,
                'workspaces' => $workspaces,
            ];
            $json = json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT);
            if ($json === false) {
                throw new RuntimeException('Encodage de la sauvegarde impossible.');
            }
            $filename = 'md8-backup-' . date('Ymd-His') . '-' . bin2hex(random_bytes(3)) . '.json';
            if (file_put_contents($dir . '/' . $filename, $json, LOCK_EX) === false) {
                throw new RuntimeException('Écriture de la sauvegarde impossible.');
            }
            @chmod($dir . '/' . $filename, 0640);
            md8_audit($pdo, $actor, 'admin.backup_create', $filename, 'octets=' . strlen($json));
            admin_flash('Sauvegarde créée : ' . $filename . ' (' . fmt_bytes(strlen($json)) . ').');
        } elseif ($action === 'delete_backup') {
            $file = basename((string) ($_POST['file'] ?? ''));
            if (!preg_match('/^md8-backup-[0-9]{8}-[0-9]{6}-[a-f0-9]{6}\.json$/', $file)) {
                throw new RuntimeException('Nom de sauvegarde invalide.');
            }
            $path = __DIR__ . '/backups/' . $file;
            if (is_file($path)) {
                unlink($path);
                md8_audit($pdo, $actor, 'admin.backup_delete', $file);
                admin_flash('Sauvegarde supprimée.');
            }
        } elseif ($action === 'approve_request' || $action === 'reject_request') {
            $id = (int) ($_POST['id'] ?? 0);
            $stmt = $pdo->prepare('SELECT * FROM md8_access_requests WHERE id = ? LIMIT 1');
            $stmt->execute([$id]);
            $req = $stmt->fetch();
            if (!$req) {
                throw new RuntimeException('Demande introuvable.');
            }
            if ($req['status'] !== 'pending') {
                throw new RuntimeException('Cette demande a déjà été traitée.');
            }
            if ($action === 'reject_request') {
                $upd = $pdo->prepare("UPDATE md8_access_requests SET status = 'rejected', handled_by = ?, handled_at = NOW() WHERE id = ?");
                $upd->execute([$adminId, $id]);
                md8_audit($pdo, $actor, 'admin.request_reject', 'request:' . $id, (string) $req['email']);
                admin_flash('Demande refusée.');
            } else {
                $issued = admin_issue_login_link($pdo, (string) $req['email'], (string) ($req['name'] ?? ''));
                $upd = $pdo->prepare("UPDATE md8_access_requests SET status = 'approved', handled_by = ?, handled_at = NOW() WHERE id = ?");
                $upd->execute([$adminId, $id]);
                md8_audit($pdo, $actor, 'admin.request_approve', 'request:' . $id, (string) $req['email']);
                $mail = $issued['mail'];
                admin_flash('Demande approuvée. Lien de connexion envoyé à ' . $req['email'] . ($mail[0] ? '.' : ' — e-mail non envoyé : ' . $mail[1] . ' (configurez mail.local.php).'));
            }
        } elseif ($action === 'resend_invite_email') {
            $id = (int) ($_POST['id'] ?? 0);
            $stmt = $pdo->prepare('SELECT name, email FROM md8_access_requests WHERE id = ? LIMIT 1');
            $stmt->execute([$id]);
            $row = $stmt->fetch();
            if (!$row) {
                throw new RuntimeException('Demande introuvable.');
            }
            $issued = admin_issue_login_link($pdo, (string) $row['email'], (string) ($row['name'] ?? ''));
            $mail = $issued['mail'];
            md8_audit($pdo, $actor, 'admin.request_resend_email', 'request:' . $id, (string) $row['email']);
            admin_flash($mail[0] ? 'Nouveau lien envoyé à ' . $row['email'] . '.' : 'E-mail non envoyé : ' . $mail[1] . '.');
        } elseif ($action === 'delete_request') {
            $id = (int) ($_POST['id'] ?? 0);
            $stmt = $pdo->prepare('DELETE FROM md8_access_requests WHERE id = ?');
            $stmt->execute([$id]);
            md8_audit($pdo, $actor, 'admin.request_delete', 'request:' . $id);
            admin_flash('Demande supprimée.');
        } elseif ($action === 'publish_release') {
            $version = trim((string) ($_POST['version'] ?? ''));
            $build = trim((string) ($_POST['build'] ?? ''));
            $notes = trim((string) ($_POST['notes'] ?? ''));
            $downloadUrl = trim((string) ($_POST['download_url'] ?? ''));
            $schemaVersion = max(1, min(999, (int) ($_POST['schema_version'] ?? MD8_SCHEMA_VERSION)));
            if (!preg_match('/^[0-9A-Za-z._-]{1,40}$/', $version)) {
                throw new RuntimeException('Numéro de version invalide.');
            }
            if ($downloadUrl !== '' && !preg_match('#^(https?://|/)#i', $downloadUrl)) {
                throw new RuntimeException('URL de téléchargement invalide (https://… ou /…).');
            }
            if ($schemaVersion < MD8_SCHEMA_VERSION && empty($_POST['confirm_rollback'])) {
                throw new RuntimeException('Schéma ' . $schemaVersion . ' antérieur au schéma serveur ' . MD8_SCHEMA_VERSION . ' : cochez « Confirmer le retour arrière » pour publier malgré tout.');
            }
            $pdo->beginTransaction();
            $upd = $pdo->prepare('UPDATE md8_releases SET active = 0');
            $upd->execute();
            $ins = $pdo->prepare('INSERT INTO md8_releases (version, build, notes, download_url, schema_version, active, created_by, created_at, activated_at) VALUES (?, ?, ?, ?, ?, 1, ?, NOW(), NOW())');
            $ins->execute([$version, substr($build, 0, 60), $notes !== '' ? $notes : null, substr($downloadUrl, 0, 500), $schemaVersion, $adminId]);
            $pdo->commit();
            md8_audit($pdo, $actor, 'admin.release_publish', $version, 'build=' . $build . ' schema=' . $schemaVersion);
            admin_flash('Version publiée : ' . $version . ' (' . $build . ').');
        } elseif ($action === 'activate_release') {
            $id = (int) ($_POST['id'] ?? 0);
            $stmt = $pdo->prepare('SELECT * FROM md8_releases WHERE id = ? LIMIT 1');
            $stmt->execute([$id]);
            $rel = $stmt->fetch();
            if (!$rel) {
                throw new RuntimeException('Version introuvable.');
            }
            if ((int) $rel['schema_version'] < MD8_SCHEMA_VERSION && empty($_POST['confirm_rollback'])) {
                throw new RuntimeException('Retour arrière vers ' . $rel['version'] . ' : schéma ' . (int) $rel['schema_version'] . ' antérieur au schéma serveur ' . MD8_SCHEMA_VERSION . '. Cochez « Confirmer le retour arrière » pour forcer.');
            }
            $pdo->beginTransaction();
            $pdo->exec('UPDATE md8_releases SET active = 0');
            $upd = $pdo->prepare('UPDATE md8_releases SET active = 1, activated_at = NOW() WHERE id = ?');
            $upd->execute([$id]);
            $pdo->commit();
            md8_audit($pdo, $actor, 'admin.release_activate', (string) $rel['version'], 'schema=' . (int) $rel['schema_version']);
            admin_flash('Version active : ' . $rel['version'] . ' (' . $rel['build'] . ').');
        } elseif ($action === 'delete_release') {
            $id = (int) ($_POST['id'] ?? 0);
            $stmt = $pdo->prepare('SELECT active, version FROM md8_releases WHERE id = ? LIMIT 1');
            $stmt->execute([$id]);
            $rel = $stmt->fetch();
            if ($rel && (int) $rel['active'] === 1) {
                throw new RuntimeException('Impossible de supprimer la version active : activez-en une autre d’abord.');
            }
            $del = $pdo->prepare('DELETE FROM md8_releases WHERE id = ?');
            $del->execute([$id]);
            md8_audit($pdo, $actor, 'admin.release_delete', 'release:' . $id);
            admin_flash('Version supprimée.');
        } else {
            admin_flash('Action inconnue.', 'error');
        }
    } catch (Throwable $e) {
        admin_flash('Erreur : ' . $e->getMessage(), 'error');
    }
    admin_redirect();
}

// Telechargement d'une sauvegarde
if (($_GET['action'] ?? '') === 'download_backup') {
    admin_verify_csrf();
    $file = basename((string) ($_GET['file'] ?? ''));
    if (!preg_match('/^md8-backup-[0-9]{8}-[0-9]{6}-[a-f0-9]{6}\.json$/', $file)) {
        http_response_code(400);
        exit('Nom de sauvegarde invalide.');
    }
    $path = __DIR__ . '/backups/' . $file;
    if (!is_file($path)) {
        http_response_code(404);
        exit('Sauvegarde introuvable.');
    }
    header('Content-Type: application/json; charset=utf-8');
    header('Content-Disposition: attachment; filename="' . $file . '"');
    header('Content-Length: ' . (string) filesize($path));
    header('Cache-Control: no-store');
    readfile($path);
    exit;
}

// Donnees du tableau de bord
$flash = admin_flash();
$csrf = admin_csrf();
$users = $pdo->query(
    'SELECT u.id, u.email, u.role, u.quota_bytes, u.created_at, u.updated_at,
            w.revision, w.data, w.updated_at AS workspace_updated
     FROM md8_users u LEFT JOIN md8_workspaces w ON w.user_id = u.id
     ORDER BY u.id ASC'
)->fetchAll();
$workspaceSummary = [];
$totalDocs = 0; $totalImages = 0; $totalFiles = 0; $totalWorkspaceBytes = 0;
foreach ($users as &$u) {
    $docs = 0; $images = 0; $files = 0; $bytes = strlen((string) ($u['data'] ?? ''));
    if (!empty($u['data'])) {
        $decoded = md8_decode_workspace($u['data']);
        $docs = count($decoded['docs']);
        $images = count($decoded['images']);
        $files = count($decoded['files']);
    }
    $u['doc_count'] = $docs;
    $u['image_count'] = $images;
    $u['file_count'] = $files;
    $u['workspace_bytes'] = $bytes;
    $totalDocs += $docs; $totalImages += $images; $totalFiles += $files; $totalWorkspaceBytes += $bytes;
}
unset($u);
$devices = $pdo->query(
    'SELECT d.id, d.user_id, d.device_id, d.first_seen, d.last_seen, d.revoked_at, u.email
     FROM md8_devices d JOIN md8_users u ON u.id = d.user_id
     ORDER BY d.last_seen DESC LIMIT 200'
)->fetchAll();
$invitations = $pdo->query(
    'SELECT i.*, u.email AS used_email
     FROM md8_invitations i LEFT JOIN md8_users u ON u.id = i.used_by
     ORDER BY i.id DESC LIMIT 100'
)->fetchAll();
$audit = $pdo->query('SELECT actor, action, target, details, ip, created_at FROM md8_audit_log ORDER BY id DESC LIMIT 100')->fetchAll();
$backupFiles = [];
$backupDir = __DIR__ . '/backups';
if (is_dir($backupDir)) {
    foreach (glob($backupDir . '/md8-backup-*.json') ?: [] as $path) {
        $backupFiles[] = ['name' => basename($path), 'size' => (int) filesize($path), 'mtime' => (int) filemtime($path)];
    }
    usort($backupFiles, function ($a, $b) { return $b['mtime'] <=> $a['mtime']; });
}
$requests = $pdo->query("SELECT r.*, i.code AS invite_code FROM md8_access_requests r LEFT JOIN md8_invitations i ON i.id = r.invite_id ORDER BY CASE WHEN r.status = 'pending' THEN 0 ELSE 1 END, r.id DESC LIMIT 100")->fetchAll();
$pendingRequests = 0;
foreach ($requests as $rq) { if ($rq['status'] === 'pending') $pendingRequests++; }
$releases = $pdo->query('SELECT * FROM md8_releases ORDER BY id DESC LIMIT 100')->fetchAll();
$activeRelease = null;
foreach ($releases as $rel) { if ((int) $rel['active'] === 1) { $activeRelease = $rel; break; } }
$hostsConfig = md8_load_local_config('hosts');
$hosts = [['name' => md8_instance_name() . ' (ce serveur)', 'self' => true]];
foreach ((array) ($hostsConfig['hosts'] ?? []) as $host) {
    if (is_array($host)) {
        $hosts[] = $host;
    }
}
$hostHealth = array_map('admin_host_health', $hosts);
$activeInvites = 0;
foreach ($invitations as $inv) {
    if ($inv['used_at'] === null && ($inv['expires_at'] === null || strtotime((string) $inv['expires_at']) >= time())) {
        $activeInvites++;
    }
}
?>
<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Administration — ScribeMD 8</title>
<style>
:root{--bg:#f3eee5;--card:#fffdf8;--ink:#24201a;--muted:#6f665a;--line:#ddd4c4;--accent:#9c4a2c;--accent-soft:#f3e3d8;--ok:#4f6a43;--bad:#a43b20;--warn:#8a6a2f}
*{box-sizing:border-box}html{scroll-behavior:smooth}body{margin:0;background:var(--bg);color:var(--ink);font-family:system-ui,-apple-system,"Segoe UI",sans-serif;font-size:13px;line-height:1.5}
a{color:var(--accent)}code{font-family:ui-monospace,Consolas,monospace;font-size:11px;background:#f1ebdf;padding:1px 4px;border-radius:4px}
.top{display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap;padding:14px 22px;background:#24201a;color:#f8f4ec}
.top .brand{display:flex;align-items:center;gap:10px;font-weight:650}.top .brand small{font-weight:400;opacity:.7;margin-left:6px}
.top form{margin:0}.top button{background:transparent;color:#f8f4ec;border:1px solid rgba(255,255,255,.3);border-radius:7px;padding:6px 10px;cursor:pointer;font:inherit}
.top .who{font-size:11.5px;opacity:.85;margin-right:8px}
nav.tabs{display:flex;gap:4px;flex-wrap:wrap;padding:10px 22px;background:#fffdf8;border-bottom:1px solid var(--line);position:sticky;top:0;z-index:5}
nav.tabs a{text-decoration:none;color:var(--muted);padding:6px 10px;border-radius:7px;font-weight:600;font-size:12px}nav.tabs a:hover{background:var(--accent-soft);color:var(--accent)}
main{max-width:1280px;margin:0 auto;padding:18px 22px 60px}
.flash{padding:10px 13px;border-radius:9px;margin-bottom:14px;border:1px solid #c9d6c1;background:#edf4e9;color:#36502c;word-break:break-all}.flash.error{border-color:#e6bfb2;background:#fbe8e2;color:#8c3b20}
.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin-bottom:16px}
.stat{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:12px 14px}.stat span{display:block;font-size:10.5px;letter-spacing:.06em;text-transform:uppercase;color:var(--muted)}.stat strong{display:block;font-size:21px;margin-top:3px;font-family:Georgia,serif}
section.card{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:16px 18px;margin-bottom:16px}
section.card h2{margin:0 0 4px;font-family:Georgia,serif;font-size:19px}section.card .hint{margin:0 0 12px;color:var(--muted);font-size:11.5px}
table{width:100%;border-collapse:collapse;font-size:12px}th,td{text-align:left;padding:7px 6px;border-bottom:1px solid #ece5d8;vertical-align:top}th{font-size:10px;text-transform:uppercase;letter-spacing:.06em;color:var(--muted);font-weight:650}
.table-wrap{overflow-x:auto}td form{display:inline-flex;gap:4px;align-items:center;flex-wrap:wrap;margin:0}
input[type=text],input[type=email],input[type=password],input[type=number],select,textarea{height:30px;border:1px solid #d9cfbf;border-radius:7px;padding:0 8px;font:inherit;font-size:12px;background:#fff;color:var(--ink)}
textarea{height:auto;padding:6px 8px;min-height:60px;width:100%}
input[type=number]{width:68px}select{height:30px}.quota{width:66px}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:5px;height:30px;padding:0 10px;border-radius:7px;border:1px solid #d9cfbf;background:#fff;color:var(--ink);font:inherit;font-size:11.5px;font-weight:600;cursor:pointer;text-decoration:none}
.btn:hover{border-color:#bca88d;background:#faf5ea}.btn.primary{background:var(--accent);border-color:var(--accent);color:#fff}.btn.primary:hover{background:#873c21}.btn.danger{color:var(--bad);border-color:#e3c0b4}.btn.small{height:26px;padding:0 7px;font-size:10.5px}
.badge{display:inline-block;padding:2px 7px;border-radius:999px;font-size:10px;font-weight:650;background:#edf4e9;color:var(--ok);white-space:nowrap}.badge.admin{background:var(--accent-soft);color:#7d3820}.badge.bad{background:#fbe8e2;color:var(--bad)}.badge.used{background:#f1ebdf;color:var(--muted)}.badge.warn{background:#f7eed8;color:var(--warn)}
.row-form{display:flex;flex-wrap:wrap;gap:6px;align-items:flex-end}.row-form label{display:flex;flex-direction:column;gap:3px;font-size:10.5px;color:var(--muted)}
.invite-link{display:flex;gap:5px;align-items:center;flex-wrap:wrap}.invite-link input{width:min(420px,55vw);font-family:ui-monospace,Consolas,monospace;font-size:10.5px}
.muted{color:var(--muted)}.mono{font-family:ui-monospace,Consolas,monospace;font-size:11px}.small{font-size:11px}
@media(max-width:760px){main{padding:12px}.top{padding:12px}.tabs{padding:8px 12px}}
</style>
</head>
<body>
<header class="top">
  <div class="brand">ScribeMD 8 · Console d’administration <small><?= h(md8_instance_name()) ?> · API <?= h(MD8_API_VERSION) ?></small></div>
  <form method="post" action="admin.php">
    <span class="who"><?= h($admin['email']) ?></span>
    <input type="hidden" name="action" value="logout"><input type="hidden" name="csrf" value="<?= h($csrf) ?>">
    <button type="submit">Se déconnecter</button>
  </form>
</header>
<nav class="tabs">
  <a href="#sante">Santé des hôtes</a>
  <a href="#utilisateurs">Utilisateurs</a>
  <a href="#invitations">Invitations / test</a>
  <a href="#demandes">Demandes de test</a>
  <a href="#publications">Publications / mises à jour</a>
  <a href="#appareils">Appareils</a>
  <a href="#sauvegardes">Sauvegardes</a>
  <a href="#audit">Journal d’audit</a>
</nav>
<main>
  <?php if ($flash): ?><div class="flash <?= h($flash['type']) ?>"><?= h($flash['text']) ?></div><?php endif; ?>

  <div class="cards">
    <div class="stat"><span>Utilisateurs</span><strong><?= count($users) ?></strong></div>
    <div class="stat"><span>Documents synchronisés</span><strong><?= $totalDocs ?></strong></div>
    <div class="stat"><span>Images / fichiers</span><strong><?= $totalImages ?> / <?= $totalFiles ?></strong></div>
    <div class="stat"><span>Espace des espaces de travail</span><strong><?= h(fmt_bytes($totalWorkspaceBytes)) ?></strong></div>
    <div class="stat"><span>Appareils suivis</span><strong><?= count($devices) ?></strong></div>
    <div class="stat"><span>Invitations actives</span><strong><?= $activeInvites ?></strong></div>
    <div class="stat"><span>Sauvegardes</span><strong><?= count($backupFiles) ?></strong></div>
    <div class="stat"><span>Demandes en attente</span><strong><?= $pendingRequests ?></strong></div>
    <div class="stat"><span>Version publiée</span><strong><?= h($activeRelease ? $activeRelease['version'] : '—') ?></strong></div>
  </div>

  <section class="card" id="sante">
    <h2>Santé des hôtes</h2>
    <p class="hint">Vérification serveur à serveur de <code>health.php</code>. Ajoutez d’autres hôtes dans <code>hosts.local.php</code> (Pi, OVH…).</p>
    <div class="table-wrap"><table>
      <thead><tr><th>Hôte</th><th>URL</th><th>État</th><th>Version / build</th><th>Base</th></tr></thead>
      <tbody>
      <?php foreach ($hostHealth as $host): ?>
        <tr>
          <td><strong><?= h($host['name']) ?></strong></td>
          <td class="mono"><?= h($host['url']) ?></td>
          <td><?php if ($host['ok']): ?><span class="badge">En ligne</span><?php else: ?><span class="badge bad">Hors ligne</span> <span class="small muted"><?= h($host['error']) ?></span><?php endif; ?></td>
          <td><?= h(trim(($host['version'] ?? '') . ' ' . ($host['build'] ?? ''))) ?: '—' ?></td>
          <td><?= !empty($host['db']) ? 'OK' : '—' ?></td>
        </tr>
      <?php endforeach; ?>
      </tbody>
    </table></div>
  </section>

  <section class="card" id="utilisateurs">
    <h2>Utilisateurs</h2>
    <p class="hint">Comptes, rôles, quotas de synchronisation, réinitialisation de mot de passe et suppression.</p>
    <form method="post" action="admin.php" class="row-form" style="margin-bottom:14px">
      <input type="hidden" name="action" value="create_user"><input type="hidden" name="csrf" value="<?= h($csrf) ?>">
      <label>E-mail<input type="email" name="email" required placeholder="utilisateur@exemple.fr"></label>
      <label>Mot de passe (10 min.)<input type="password" name="password" required minlength="10" autocomplete="new-password"></label>
      <label>Rôle<select name="role"><option value="user">Utilisateur</option><option value="admin">Administrateur</option></select></label>
      <label>Quota (Mo)<input type="number" name="quota_mb" value="64" min="1" max="2048"></label>
      <button class="btn primary" type="submit">Créer l’utilisateur</button>
    </form>
    <div class="table-wrap"><table>
      <thead><tr><th>ID</th><th>E-mail</th><th>Rôle / quota</th><th>Espace</th><th>Mise à jour du rôle</th><th>Mot de passe</th><th></th></tr></thead>
      <tbody>
      <?php foreach ($users as $u): $quotaMb = max(1, (int) round(((int) $u['quota_bytes']) / 1048576)); ?>
        <tr>
          <td><?= (int) $u['id'] ?></td>
          <td><strong><?= h($u['email']) ?></strong><br><span class="small muted">Créé <?= h($u['created_at']) ?></span></td>
          <td><span class="badge <?= $u['role'] === 'admin' ? 'admin' : '' ?>"><?= h($u['role']) ?></span><br><span class="small muted"><?= $quotaMb ?> Mo</span></td>
          <td class="small">rév. <?= (int) ($u['revision'] ?? 0) ?> · <?= $u['doc_count'] ?> doc. · <?= $u['image_count'] ?> img. · <?= $u['file_count'] ?> fich.<br><span class="muted"><?= h(fmt_bytes((int) $u['workspace_bytes'])) ?></span></td>
          <td>
            <form method="post" action="admin.php">
              <input type="hidden" name="action" value="update_user"><input type="hidden" name="csrf" value="<?= h($csrf) ?>" ><input type="hidden" name="id" value="<?= (int) $u['id'] ?>">
              <select name="role"><option value="user"<?= $u['role'] !== 'admin' ? ' selected' : '' ?>>Utilisateur</option><option value="admin"<?= $u['role'] === 'admin' ? ' selected' : '' ?>>Admin</option></select>
              <input type="number" class="quota" name="quota_mb" value="<?= $quotaMb ?>" min="1" max="2048" title="Quota en Mo">
              <button class="btn small" type="submit">Enregistrer</button>
            </form>
          </td>
          <td>
            <form method="post" action="admin.php">
              <input type="hidden" name="action" value="reset_password"><input type="hidden" name="csrf" value="<?= h($csrf) ?>"><input type="hidden" name="id" value="<?= (int) $u['id'] ?>">
              <input type="password" name="password" placeholder="Nouveau mot de passe" minlength="10" required style="width:130px">
              <button class="btn small" type="submit">Réinitialiser</button>
            </form>
          </td>
          <td>
            <?php if ((int) $u['id'] !== (int) $admin['id']): ?>
            <form method="post" action="admin.php" onsubmit="return confirm('Supprimer cet utilisateur et son espace de travail ?')">
              <input type="hidden" name="action" value="delete_user"><input type="hidden" name="csrf" value="<?= h($csrf) ?>"><input type="hidden" name="id" value="<?= (int) $u['id'] ?>">
              <button class="btn small danger" type="submit">Supprimer</button>
            </form>
            <?php endif; ?>
          </td>
        </tr>
      <?php endforeach; ?>
      </tbody>
    </table></div>
  </section>

  <section class="card" id="invitations">
    <h2>Invitations / accès de test</h2>
    <p class="hint">Créez un lien unique : l’invité ouvre <code>invite.php?code=…</code>, choisit son mot de passe, puis se connecte dans l’application (Paramètres › Réglage serveur).</p>
    <form method="post" action="admin.php" class="row-form" style="margin-bottom:14px">
      <input type="hidden" name="action" value="create_invite"><input type="hidden" name="csrf" value="<?= h($csrf) ?>">
      <label>E-mail imposé (facultatif)<input type="email" name="email" placeholder="invite@exemple.fr"></label>
      <label>Note<input type="text" name="note" placeholder="Test OVH, relecture…" maxlength="255"></label>
      <label>Validité (jours)<input type="number" name="expires_days" value="7" min="1" max="90"></label>
      <button class="btn primary" type="submit">Créer l’invitation</button>
    </form>
    <div class="table-wrap"><table>
      <thead><tr><th>Créée</th><th>E-mail / note</th><th>Lien</th><th>État</th><th></th></tr></thead>
      <tbody>
      <?php foreach ($invitations as $inv):
        $expired = $inv['expires_at'] !== null && strtotime((string) $inv['expires_at']) < time();
        $used = $inv['used_at'] !== null;
        $link = base_url_dir() . '/invite.php?code=' . $inv['code'];
      ?>
        <tr>
          <td class="small"><?= h($inv['created_at']) ?><br><span class="muted">exp. <?= h($inv['expires_at'] ?? '—') ?></span></td>
          <td class="small"><strong><?= h($inv['email'] ?: '—') ?></strong><br><span class="muted"><?= h($inv['note'] ?: '') ?></span></td>
          <td><div class="invite-link"><input type="text" readonly value="<?= h($link) ?>" onclick="this.select()"></div></td>
          <td><?php if ($used): ?><span class="badge used">Utilisée</span> <span class="small muted"><?= h($inv['used_email'] ?? '') ?></span><?php elseif ($expired): ?><span class="badge bad">Expirée</span><?php else: ?><span class="badge">Active</span><?php endif; ?></td>
          <td>
            <form method="post" action="admin.php">
              <input type="hidden" name="action" value="delete_invite"><input type="hidden" name="csrf" value="<?= h($csrf) ?>"><input type="hidden" name="id" value="<?= (int) $inv['id'] ?>">
              <button class="btn small danger" type="submit">Supprimer</button>
            </form>
          </td>
        </tr>
      <?php endforeach; ?>
      <?php if (!$invitations): ?><tr><td colspan="5" class="muted">Aucune invitation pour l’instant.</td></tr><?php endif; ?>
      </tbody>
    </table></div>
  </section>

  <section class="card" id="demandes">
    <h2>Demandes de lien de test</h2>
    <p class="hint">Demandes envoyées depuis le mini-site ou l'application. Approuver envoie automatiquement un lien de connexion unique (15 min) à l’adresse du demandeur.</p>
    <div class="table-wrap"><table>
      <thead><tr><th>Date</th><th>Demandeur</th><th>Message</th><th>État</th><th></th></tr></thead>
      <tbody>
      <?php foreach ($requests as $rq): ?>
        <tr>
          <td class="small"><?= h($rq['created_at']) ?><br><span class="muted mono"><?= h($rq['ip']) ?></span></td>
          <td><strong><?= h($rq['name']) ?></strong><br><span class="small mono"><?= h($rq['email']) ?></span></td>
          <td class="small" style="max-width:320px"><?= nl2br(h($rq['message'] ?? '')) ?></td>
          <td>
            <?php if ($rq['status'] === 'pending'): ?><span class="badge warn">En attente</span>
            <?php elseif ($rq['status'] === 'approved'): ?><span class="badge">Approuvée</span>
              <?php if (!empty($rq['invite_code'])): ?><br><span class="small mono"><?= h($rq['invite_code']) ?></span><?php endif; ?>
              <form method="post" action="admin.php" style="margin-top:4px">
                <input type="hidden" name="action" value="resend_invite_email"><input type="hidden" name="csrf" value="<?= h($csrf) ?>"><input type="hidden" name="id" value="<?= (int) $rq['id'] ?>">
                <button class="btn small" type="submit">Renvoyer le lien</button>
              </form>
            <?php else: ?><span class="badge bad">Refusée</span><?php endif; ?>
          </td>
          <td>
            <?php if ($rq['status'] === 'pending'): ?>
            <form method="post" action="admin.php" style="display:inline-flex;margin-bottom:4px">
              <input type="hidden" name="action" value="approve_request"><input type="hidden" name="csrf" value="<?= h($csrf) ?>"><input type="hidden" name="id" value="<?= (int) $rq['id'] ?>">
              <button class="btn small primary" type="submit">Approuver</button>
            </form>
            <form method="post" action="admin.php" style="display:inline-flex;margin-bottom:4px">
              <input type="hidden" name="action" value="reject_request"><input type="hidden" name="csrf" value="<?= h($csrf) ?>"><input type="hidden" name="id" value="<?= (int) $rq['id'] ?>">
              <button class="btn small" type="submit">Refuser</button>
            </form>
            <?php endif; ?>
            <form method="post" action="admin.php" style="display:inline-flex" onsubmit="return confirm('Supprimer cette demande ?')">
              <input type="hidden" name="action" value="delete_request"><input type="hidden" name="csrf" value="<?= h($csrf) ?>"><input type="hidden" name="id" value="<?= (int) $rq['id'] ?>">
              <button class="btn small danger" type="submit">Supprimer</button>
            </form>
          </td>
        </tr>
      <?php endforeach; ?>
      <?php if (!$requests): ?><tr><td colspan="5" class="muted">Aucune demande pour l’instant.</td></tr><?php endif; ?>
      </tbody>
    </table></div>
  </section>

  <section class="card" id="publications">
    <h2>Publications / mises à jour</h2>
    <p class="hint">Version publiée par <code>update.php</code> et vérifiée par l’application (Pi prioritaire, OVH en secours). Un retour arrière vers un schéma plus ancien demande une confirmation explicite.</p>
    <p class="small">Version active : <?php if ($activeRelease): ?><span class="badge"><?= h($activeRelease['version']) ?></span> <span class="muted"><?= h($activeRelease['build']) ?> · schéma <?= (int) $activeRelease['schema_version'] ?> · <?= h($activeRelease['activated_at']) ?></span><?php else: ?><span class="badge warn">Aucune publication</span> <span class="muted">update.php renvoie les valeurs par défaut (8.0 / 20261228-cloud, schéma <?= MD8_SCHEMA_VERSION ?>)</span><?php endif; ?></p>
    <form method="post" action="admin.php" class="row-form" style="margin-bottom:14px">
      <input type="hidden" name="action" value="publish_release"><input type="hidden" name="csrf" value="<?= h($csrf) ?>">
      <label>Version<input type="text" name="version" required placeholder="8.1.0"></label>
      <label>Build<input type="text" name="build" placeholder="20270101-1200"></label>
      <label>URL de téléchargement<input type="text" name="download_url" placeholder="https://…/scribemd8-setup.exe" style="width:240px"></label>
      <label>Schéma<input type="number" name="schema_version" value="<?= MD8_SCHEMA_VERSION ?>" min="1" max="999"></label>
      <label style="flex:1 1 100%">Notes de version<textarea name="notes" rows="2" placeholder="Nouveautés de cette version…"></textarea></label>
      <label style="flex-direction:row;align-items:center;gap:5px"><input type="checkbox" name="confirm_rollback" value="1"> Confirmer le retour arrière</label>
      <button class="btn primary" type="submit">Publier cette version</button>
    </form>
    <div class="table-wrap"><table>
      <thead><tr><th>Version</th><th>Build</th><th>Schéma</th><th>Notes / URL</th><th>Publiée</th><th></th></tr></thead>
      <tbody>
      <?php foreach ($releases as $rel): ?>
        <tr>
          <td><strong><?= h($rel['version']) ?></strong> <?= (int) $rel['active'] === 1 ? '<span class="badge">Active</span>' : '' ?></td>
          <td class="mono small"><?= h($rel['build']) ?></td>
          <td><?= (int) $rel['schema_version'] ?><?= (int) $rel['schema_version'] < MD8_SCHEMA_VERSION ? ' <span class="badge warn">ancien</span>' : '' ?></td>
          <td class="small" style="max-width:300px"><?= nl2br(h($rel['notes'] ?? '')) ?><?php if (!empty($rel['download_url'])): ?><br><span class="mono"><?= h($rel['download_url']) ?></span><?php endif; ?></td>
          <td class="small"><?= h($rel['created_at']) ?></td>
          <td>
            <?php if ((int) $rel['active'] !== 1): ?>
            <form method="post" action="admin.php" style="display:inline-flex;margin-bottom:4px">
              <input type="hidden" name="action" value="activate_release"><input type="hidden" name="csrf" value="<?= h($csrf) ?>"><input type="hidden" name="id" value="<?= (int) $rel['id'] ?>">
              <label class="small" style="display:inline-flex;align-items:center;gap:4px"><input type="checkbox" name="confirm_rollback" value="1"> confirmer</label>
              <button class="btn small" type="submit">Activer</button>
            </form>
            <form method="post" action="admin.php" style="display:inline-flex" onsubmit="return confirm('Supprimer cette version ?')">
              <input type="hidden" name="action" value="delete_release"><input type="hidden" name="csrf" value="<?= h($csrf) ?>"><input type="hidden" name="id" value="<?= (int) $rel['id'] ?>">
              <button class="btn small danger" type="submit">Supprimer</button>
            </form>
            <?php endif; ?>
          </td>
        </tr>
      <?php endforeach; ?>
      <?php if (!$releases): ?><tr><td colspan="6" class="muted">Aucune version publiée pour l’instant.</td></tr><?php endif; ?>
      </tbody>
    </table></div>
  </section>

  <section class="card" id="appareils">
    <h2>Appareils de synchronisation</h2>
    <p class="hint">Chaque appareil qui synchronise est enregistré. Un appareil révoqué reçoit une erreur 403 et ne peut plus synchroniser.</p>
    <div class="table-wrap"><table>
      <thead><tr><th>Utilisateur</th><th>Appareil</th><th>Première vue</th><th>Dernière vue</th><th>État</th><th></th></tr></thead>
      <tbody>
      <?php foreach ($devices as $d): ?>
        <tr>
          <td><?= h($d['email']) ?></td>
          <td class="mono"><?= h($d['device_id']) ?></td>
          <td class="small"><?= h($d['first_seen']) ?></td>
          <td class="small"><?= h($d['last_seen']) ?></td>
          <td><?php if ($d['revoked_at'] !== null): ?><span class="badge bad">Révoqué</span><?php else: ?><span class="badge">Actif</span><?php endif; ?></td>
          <td>
            <form method="post" action="admin.php">
              <input type="hidden" name="action" value="<?= $d['revoked_at'] !== null ? 'restore_device' : 'revoke_device' ?>"><input type="hidden" name="csrf" value="<?= h($csrf) ?>"><input type="hidden" name="id" value="<?= (int) $d['id'] ?>">
              <button class="btn small<?= $d['revoked_at'] !== null ? '' : ' danger' ?>" type="submit"><?= $d['revoked_at'] !== null ? 'Réautoriser' : 'Révoquer' ?></button>
            </form>
          </td>
        </tr>
      <?php endforeach; ?>
      <?php if (!$devices): ?><tr><td colspan="6" class="muted">Aucun appareil enregistré.</td></tr><?php endif; ?>
      </tbody>
    </table></div>
  </section>

  <section class="card" id="sauvegardes">
    <h2>Sauvegardes</h2>
    <p class="hint">Export JSON des comptes (sans mots de passe) et des espaces de travail, stocké dans <code>server/backups/</code> (accès web refusé).</p>
    <form method="post" action="admin.php" style="margin-bottom:12px">
      <input type="hidden" name="action" value="create_backup"><input type="hidden" name="csrf" value="<?= h($csrf) ?>">
      <button class="btn primary" type="submit">Créer une sauvegarde</button>
    </form>
    <div class="table-wrap"><table>
      <thead><tr><th>Fichier</th><th>Taille</th><th>Date</th><th></th></tr></thead>
      <tbody>
      <?php foreach ($backupFiles as $b): ?>
        <tr>
          <td class="mono"><?= h($b['name']) ?></td>
          <td><?= h(fmt_bytes((int) $b['size'])) ?></td>
          <td class="small"><?= h(date('Y-m-d H:i:s', (int) $b['mtime'])) ?></td>
          <td>
            <a class="btn small" href="admin.php?action=download_backup&amp;file=<?= h(rawurlencode($b['name'])) ?>&amp;csrf=<?= h($csrf) ?>">Télécharger</a>
            <form method="post" action="admin.php" style="display:inline-flex" onsubmit="return confirm('Supprimer cette sauvegarde ?')">
              <input type="hidden" name="action" value="delete_backup"><input type="hidden" name="csrf" value="<?= h($csrf) ?>"><input type="hidden" name="file" value="<?= h($b['name']) ?>">
              <button class="btn small danger" type="submit">Supprimer</button>
            </form>
          </td>
        </tr>
      <?php endforeach; ?>
      <?php if (!$backupFiles): ?><tr><td colspan="4" class="muted">Aucune sauvegarde.</td></tr><?php endif; ?>
      </tbody>
    </table></div>
  </section>

  <section class="card" id="audit">
    <h2>Journal d’audit</h2>
    <p class="hint">100 dernières actions : connexions, synchronisations, opérations d’administration.</p>
    <div class="table-wrap"><table>
      <thead><tr><th>Date</th><th>Acteur</th><th>Action</th><th>Cible</th><th>Détails</th><th>IP</th></tr></thead>
      <tbody>
      <?php foreach ($audit as $a): ?>
        <tr>
          <td class="small"><?= h($a['created_at']) ?></td>
          <td class="small"><?= h($a['actor']) ?></td>
          <td><code><?= h($a['action']) ?></code></td>
          <td class="small"><?= h($a['target']) ?></td>
          <td class="small muted"><?= h($a['details'] ?? '') ?></td>
          <td class="small mono"><?= h($a['ip']) ?></td>
        </tr>
      <?php endforeach; ?>
      <?php if (!$audit): ?><tr><td colspan="6" class="muted">Journal vide.</td></tr><?php endif; ?>
      </tbody>
    </table></div>
  </section>
</main>
</body>
</html>
