<?php
declare(strict_types=1);
require __DIR__ . '/api_bootstrap.php';

md8_handle_preflight();
md8_require_method('POST');

$raw = file_get_contents('php://input');
$isJson = false;
$body = [];
if (is_string($raw) && trim($raw) !== '') {
    $decoded = json_decode($raw, true);
    if (is_array($decoded)) {
        $body = $decoded;
        $isJson = true;
    } elseif (strpos((string) ($_SERVER['CONTENT_TYPE'] ?? ''), 'application/x-www-form-urlencoded') !== false) {
        parse_str($raw, $body);
    }
}
if (!$body) {
    $body = $_POST;
}

function req_reply(bool $isJson, int $status, array $payload): never
{
    if ($isJson) {
        md8_json_response($status, $payload);
    }
    md8_apply_cors();
    http_response_code($status);
    header('Content-Type: text/html; charset=utf-8');
    $ok = !empty($payload['ok']);
    echo '<!DOCTYPE html><html lang="fr"><meta charset="utf-8"><title>Demande d’accès</title><body style="font-family:system-ui;padding:30px;background:#f3eee5"><div style="max-width:520px;margin:auto;background:#fffdf8;border:1px solid #ddd4c4;border-radius:12px;padding:22px"><h1>' . ($ok ? 'Demande envoyée' : 'Demande refusée') . '</h1><p>' . htmlspecialchars((string) ($payload['message'] ?? $payload['error'] ?? ''), ENT_QUOTES, 'UTF-8') . '</p><p><a href="javascript:history.back()">Retour</a></p></div></body></html>';
    exit;
}

// Pot de miel anti-robot
if (!empty($body['website'])) {
    req_reply($isJson, 200, ['ok' => true, 'message' => 'Votre demande a été envoyée.']);
}

$name = trim((string) ($body['name'] ?? ''));
$email = strtolower(trim((string) ($body['email'] ?? '')));
$message = trim((string) ($body['message'] ?? ''));

if ($name === '' || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
    req_reply($isJson, 400, ['ok' => false, 'error' => 'Indiquez votre nom et une adresse e-mail valide.']);
}
if (strlen($message) > 2000) {
    $message = substr($message, 0, 2000);
}

try {
    $pdo = md8_db();
    md8_migrate_schema($pdo);
    $ip = substr((string) ($_SERVER['REMOTE_ADDR'] ?? ''), 0, 45);
    // Limitation simple : 5 demandes par heure et par adresse IP.
    $limit = $pdo->prepare('SELECT COUNT(*) FROM md8_access_requests WHERE ip = ? AND created_at >= DATE_SUB(NOW(), INTERVAL 1 HOUR)');
    $limit->execute([$ip]);
    if ((int) $limit->fetchColumn() >= 5) {
        req_reply($isJson, 429, ['ok' => false, 'error' => 'Trop de demandes envoyées. Réessayez plus tard.']);
    }
    $dup = $pdo->prepare("SELECT COUNT(*) FROM md8_access_requests WHERE email = ? AND status = 'pending' AND created_at >= DATE_SUB(NOW(), INTERVAL 24 HOUR)");
    $dup->execute([$email]);
    if ((int) $dup->fetchColumn() > 0) {
        req_reply($isJson, 200, ['ok' => true, 'message' => 'Une demande est déjà en attente pour cette adresse e-mail.']);
    }
    $stmt = $pdo->prepare('INSERT INTO md8_access_requests (name, email, message, status, ip, created_at) VALUES (?, ?, ?, \'pending\', ?, NOW())');
    $stmt->execute([substr($name, 0, 120), $email, $message !== '' ? $message : null, $ip]);
    $id = (int) $pdo->lastInsertId();
    md8_audit($pdo, $email, 'access.request', 'request:' . $id, $name);
    req_reply($isJson, 200, ['ok' => true, 'message' => 'Demande envoyée. Un administrateur examinerera votre demande de lien de test.']);
} catch (Throwable $e) {
    error_log('MD8 request error: ' . $e->getMessage());
    req_reply($isJson, 500, ['ok' => false, 'error' => 'Service momentanément indisponible.']);
}
