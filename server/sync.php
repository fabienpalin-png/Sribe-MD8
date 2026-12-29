<?php
declare(strict_types=1);
require __DIR__ . '/api_bootstrap.php';

md8_handle_preflight();
md8_require_method('POST');

try {
    $user = md8_require_auth();
} catch (Throwable $e) {
    error_log('MD8 sync auth error: ' . $e->getMessage());
    md8_json_response(500, ['ok' => false, 'error' => 'Erreur serveur.']);
}

$body = md8_read_json_body();
$action = (string) ($_GET['action'] ?? $body['action'] ?? '');
$deviceId = trim((string) ($body['deviceId'] ?? ''));

try {
    $pdo = md8_db();
    $userId = (int) $user['id'];
    if (!md8_touch_device($pdo, $userId, $deviceId)) {
        md8_json_response(403, ['ok' => false, 'error' => 'Appareil revoque.']);
    }

    if ($action === 'revision') {
        $stmt = $pdo->prepare('SELECT revision FROM md8_workspaces WHERE user_id = ? LIMIT 1');
        $stmt->execute([$userId]);
        $revision = $stmt->fetchColumn();
        md8_json_response(200, ['ok' => true, 'revision' => $revision === false ? 0 : (int) $revision]);
    }

    if ($action === 'pull') {
        $stmt = $pdo->prepare('SELECT revision, data FROM md8_workspaces WHERE user_id = ? LIMIT 1');
        $stmt->execute([$userId]);
        $row = $stmt->fetch();
        if (!$row) {
            md8_json_response(200, ['ok' => true, 'revision' => 0, 'data' => md8_empty_workspace()]);
        }
        md8_json_response(200, [
            'ok' => true,
            'revision' => (int) $row['revision'],
            'data' => md8_decode_workspace($row['data'] ?? null),
        ]);
    }

    if ($action !== 'push') {
        md8_json_response(400, ['ok' => false, 'error' => 'Action inconnue.']);
    }

    if (!isset($body['data']) || !is_array($body['data'])) {
        md8_json_response(400, ['ok' => false, 'error' => 'Donnees de synchronisation manquantes.']);
    }
    $baseRevision = isset($body['baseRevision']) && is_numeric($body['baseRevision']) ? (int) $body['baseRevision'] : -1;
    $normalized = md8_normalize_workspace($body['data']);
    $json = json_encode($normalized, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    if ($json === false) {
        md8_json_response(400, ['ok' => false, 'error' => 'Encodage JSON impossible.']);
    }
    if (strlen($json) > MD8_MAX_WORKSPACE_BYTES) {
        md8_json_response(413, ['ok' => false, 'error' => 'Espace de synchronisation trop volumineux.']);
    }
    $quota = (int) ($user['quota_bytes'] ?? 67108864);
    if ($quota > 0 && strlen($json) > $quota) {
        md8_json_response(413, ['ok' => false, 'error' => 'Quota de stockage depasse.']);
    }

    // Cree la ligne si elle n'existe pas encore (sans ecraser une ligne existante).
    $init = $pdo->prepare('INSERT IGNORE INTO md8_workspaces (user_id, revision, data, updated_at) VALUES (?, 0, NULL, NOW())');
    $init->execute([$userId]);

    $pdo->beginTransaction();
    $stmt = $pdo->prepare('SELECT revision, data FROM md8_workspaces WHERE user_id = ? FOR UPDATE');
    $stmt->execute([$userId]);
    $row = $stmt->fetch();
    $currentRevision = $row ? (int) $row['revision'] : 0;
    $currentData = $row ? md8_decode_workspace($row['data'] ?? null) : md8_empty_workspace();

    if ($baseRevision !== $currentRevision) {
        $pdo->commit();
        md8_json_response(409, [
            'ok' => false,
            'error' => 'conflict',
            'revision' => $currentRevision,
            'data' => $currentData,
        ]);
    }

    $nextRevision = $currentRevision + 1;
    $upd = $pdo->prepare('UPDATE md8_workspaces SET revision = ?, data = ?, updated_at = NOW() WHERE user_id = ?');
    $upd->execute([$nextRevision, $json, $userId]);
    $pdo->commit();
    md8_audit($pdo, (string) $user['email'], 'sync.push', 'user:' . $userId . ' dev:' . $deviceId, 'revision=' . $nextRevision . ' octets=' . strlen($json));

    md8_json_response(200, ['ok' => true, 'revision' => $nextRevision]);
} catch (Throwable $e) {
    if (isset($pdo) && $pdo instanceof PDO && $pdo->inTransaction()) {
        $pdo->rollBack();
    }
    error_log('MD8 sync error: ' . $e->getMessage());
    md8_json_response(500, ['ok' => false, 'error' => 'Erreur serveur.']);
}
