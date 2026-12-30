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
    if ($action === 'logout') {
        if ($currentDeviceId !== '') {
            $stmt = $pdo->prepare('UPDATE md8_devices SET revoked_at = NOW() WHERE user_id = ? AND device_id = ? AND revoked_at IS NULL');
            $stmt->execute([$userId, $currentDeviceId]);
        }
        md8_audit($pdo, (string) $user['email'], 'device.logout', 'device:' . $currentDeviceId);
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
            'message' => $mail[0] ? 'Appareil revoque. Un nouveau lien de connexion a ete envoye par e-mail.' : 'Appareil revoque. Envoi de l\'e-mail impossible : ' . $mail[1],
        ]);
    }
    md8_json_response(400, ['ok' => false, 'error' => 'Action inconnue.']);
} catch (Throwable $e) {
    error_log('MD8 devices error: ' . $e->getMessage());
    md8_json_response(500, ['ok' => false, 'error' => 'Erreur serveur.']);
}
