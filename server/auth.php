<?php
declare(strict_types=1);
require __DIR__ . '/api_bootstrap.php';

md8_handle_preflight();
md8_require_method('POST');

$body = md8_read_json_body();
$action = (string) ($_GET['action'] ?? $body['action'] ?? 'login');

if ($action === 'status') {
    $user = md8_require_auth();
    md8_json_response(200, ['ok' => true, 'success' => true, 'auth' => 'token', 'user' => $user]);
}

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
            md8_json_response(429, ['ok' => false, 'error' => 'Trop de demandes. Reessayez plus tard.']);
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
        md8_json_response(500, ['ok' => false, 'error' => 'Service momentanement indisponible.']);
    }
}

if ($action === 'exchange') {
    $deviceId = trim((string) ($body['deviceId'] ?? ''));
    $deviceLabel = trim((string) ($body['deviceLabel'] ?? ''));
    $value = trim((string) ($body['token'] ?? ($body['code'] ?? '')));
    if ($deviceId === '' || $value === '') {
        md8_json_response(400, ['ok' => false, 'error' => 'Parametres manquants.']);
    }
    try {
        $pdo = md8_db();
        md8_migrate_schema($pdo);
        $ip = substr((string) ($_SERVER['REMOTE_ADDR'] ?? ''), 0, 45);
        $failed = $pdo->prepare("SELECT COUNT(*) FROM md8_audit_log WHERE action = 'auth.link_exchange_failed' AND ip = ? AND created_at >= DATE_SUB(NOW(), INTERVAL 15 MINUTE)");
        $failed->execute([$ip]);
        if ((int) $failed->fetchColumn() >= 5) {
            md8_json_response(429, ['ok' => false, 'error' => 'Trop de tentatives. Reessayez plus tard.']);
        }
        try {
            $user = md8_consume_login_link($pdo, $value, $deviceId, $deviceLabel);
        } catch (RuntimeException $e) {
            md8_audit($pdo, 'anonyme', 'auth.link_exchange_failed', 'device:' . $deviceId, '');
            md8_json_response(401, ['ok' => false, 'error' => 'Lien invalide ou expire.']);
        }
        $token = md8_token_issue((int) $user['id'], (string) $user['email'], $deviceId);
        md8_audit($pdo, (string) $user['email'], 'auth.link_exchange', 'device:' . $deviceId, 'label=' . $deviceLabel);
        md8_json_response(200, ['ok' => true, 'token' => $token, 'user' => ['id' => (int) $user['id'], 'email' => (string) $user['email']], 'deviceId' => $deviceId]);
    } catch (Throwable $e) {
        error_log('MD8 auth exchange error: ' . $e->getMessage());
        md8_json_response(500, ['ok' => false, 'error' => 'Erreur serveur.']);
    }
}

if ($action !== 'login') {
    md8_json_response(400, ['ok' => false, 'error' => 'Action inconnue.']);
}

$email = strtolower(trim((string) ($body['email'] ?? '')));
$password = (string) ($body['password'] ?? '');
if ($email === '' || $password === '' || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
    md8_json_response(400, ['ok' => false, 'error' => 'E-mail ou mot de passe manquant.']);
}

try {
    $pdo = md8_db();
    $stmt = $pdo->prepare('SELECT id, email, password_hash FROM md8_users WHERE email = ? LIMIT 1');
    $stmt->execute([$email]);
    $user = $stmt->fetch();
    if (!$user || !password_verify($password, (string) $user['password_hash'])) {
        md8_audit($pdo, $email, 'auth.login_failed', $email);
        md8_json_response(401, ['ok' => false, 'success' => false, 'error' => 'Identifiants invalides.']);
    }
    // Rehash silencieux si PHP a fait evoluer l'algorithme par defaut.
    if (password_needs_rehash((string) $user['password_hash'], PASSWORD_DEFAULT)) {
        $upd = $pdo->prepare('UPDATE md8_users SET password_hash = ?, updated_at = NOW() WHERE id = ?');
        $upd->execute([password_hash($password, PASSWORD_DEFAULT), (int) $user['id']]);
    }
    $token = md8_token_issue((int) $user['id'], (string) $user['email']);
    md8_audit($pdo, (string) $user['email'], 'auth.login', (string) $user['email']);
    md8_json_response(200, [
        'ok' => true,
        'success' => true,
        'token' => $token,
        'user' => ['id' => (int) $user['id'], 'email' => (string) $user['email']],
    ]);
} catch (Throwable $e) {
    error_log('MD8 auth error: ' . $e->getMessage());
    md8_json_response(500, ['ok' => false, 'error' => 'Erreur serveur.']);
}
