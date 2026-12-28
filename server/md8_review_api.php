<?php
declare(strict_types=1);
require __DIR__ . '/api_bootstrap.php';

md8_handle_preflight();
md8_require_method('POST');

function rev_api_base_url(): string
{
    $https = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off');
    $scheme = $https ? 'https' : 'http';
    $host = (string) ($_SERVER['HTTP_HOST'] ?? 'localhost');
    $dir = rtrim(str_replace('\\', '/', dirname((string) ($_SERVER['SCRIPT_NAME'] ?? '/'))), '/');
    return $scheme . '://' . $host . $dir;
}

try {
    $user = md8_require_auth();
} catch (Throwable $e) {
    error_log('MD8 review auth error: ' . $e->getMessage());
    md8_json_response(500, ['ok' => false, 'error' => 'Erreur serveur.']);
}

$body = md8_read_json_body();
$action = (string) ($_GET['action'] ?? $body['action'] ?? '');
if ($action !== 'create') {
    md8_json_response(400, ['ok' => false, 'error' => 'Action inconnue.']);
}

$title = trim((string) ($body['title'] ?? 'Sans titre'));
if ($title === '') {
    $title = 'Sans titre';
}
$title = substr($title, 0, 255);
$docId = substr(trim((string) ($body['docId'] ?? '')), 0, 120);
$markdown = (string) ($body['markdown'] ?? '');
if (strlen($markdown) > 2 * 1024 * 1024) {
    md8_json_response(413, ['ok' => false, 'error' => 'Document trop volumineux pour un lien de relecture.']);
}
$reviewer = trim((string) ($body['reviewer'] ?? 'Lecteur'));
if ($reviewer === '') {
    $reviewer = 'Lecteur';
}
$reviewer = substr($reviewer, 0, 120);
$images = $body['images'] ?? [];
if (!is_array($images)) {
    $images = [];
}
$cleanImages = [];
foreach ($images as $id => $dataUrl) {
    if (is_string($id) && preg_match('/^[A-Za-z0-9_-]{1,80}$/', $id) && is_string($dataUrl) && preg_match('#^data:image/[a-z0-9.+-]+;base64,#i', $dataUrl)) {
        $cleanImages[$id] = $dataUrl;
    }
}
$imagesJson = json_encode($cleanImages, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
if ($imagesJson === false || strlen($imagesJson) > 32 * 1024 * 1024) {
    md8_json_response(413, ['ok' => false, 'error' => 'Images trop volumineuses pour un lien de relecture.']);
}
$comments = isset($body['comments']) && is_array($body['comments']) ? $body['comments'] : [];
$expiresDays = isset($body['expires_days']) && is_numeric($body['expires_days']) ? (int) $body['expires_days'] : 30;
$expiresDays = max(1, min(365, $expiresDays));

try {
    $pdo = md8_db();
    md8_migrate_schema($pdo);
    $token = bin2hex(random_bytes(16));
    $expires = date('Y-m-d H:i:s', time() + $expiresDays * 86400);
    $pdo->beginTransaction();
    $ins = $pdo->prepare('INSERT INTO md8_reviews (token, user_id, doc_id, title, markdown, images, reviewer, created_at, expires_at, closed_at) VALUES (?, ?, ?, ?, ?, ?, ?, NOW(), ?, NULL)');
    $ins->execute([$token, (int) $user['id'], $docId, $title, $markdown, $imagesJson, $reviewer, $expires]);
    $reviewId = (int) $pdo->lastInsertId();
    $insComment = $pdo->prepare('INSERT INTO md8_review_comments (review_id, author, quote, message, proposal, resolved, created_at) VALUES (?, ?, ?, ?, ?, ?, NOW())');
    foreach (array_slice($comments, 0, 200) as $comment) {
        if (!is_array($comment)) {
            continue;
        }
        $message = trim((string) ($comment['message'] ?? ''));
        if ($message === '') {
            continue;
        }
        $insComment->execute([
            $reviewId,
            substr(trim((string) ($comment['author'] ?? 'Auteur du document')) ?: 'Auteur du document', 0, 120),
            substr((string) ($comment['quote'] ?? ''), 0, 2000),
            substr($message, 0, 5000),
            isset($comment['proposal']) ? substr((string) $comment['proposal'], 0, 5000) : null,
            !empty($comment['resolved']) ? 1 : 0,
        ]);
    }
    $pdo->commit();
    md8_audit($pdo, (string) $user['email'], 'review.create', 'review:' . $reviewId, $title . ' pour ' . $reviewer);
    md8_json_response(200, [
        'ok' => true,
        'token' => $token,
        'url' => rev_api_base_url() . '/review.php?t=' . $token,
        'expires_at' => $expires,
    ]);
} catch (Throwable $e) {
    if (isset($pdo) && $pdo instanceof PDO && $pdo->inTransaction()) {
        $pdo->rollBack();
    }
    error_log('MD8 review create error: ' . $e->getMessage());
    md8_json_response(500, ['ok' => false, 'error' => 'Erreur serveur.']);
}
