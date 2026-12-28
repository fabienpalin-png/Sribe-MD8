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
