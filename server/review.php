<?php
declare(strict_types=1);
require __DIR__ . '/api_bootstrap.php';

function rv_h(mixed $value): string
{
    return htmlspecialchars((string) $value, ENT_QUOTES, 'UTF-8');
}

function rv_error_page(string $message): never
{
    http_response_code(404);
    header('Content-Type: text/html; charset=utf-8');
    header('Cache-Control: no-store');
    echo '<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Relecture indisponible</title><style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#f3eee5;color:#24201a;font-family:system-ui,sans-serif;padding:20px}.card{max-width:480px;background:#fffdf8;border:1px solid #ddd4c4;border-radius:16px;padding:24px}</style></head><body><main class="card"><h1>Lien de relecture indisponible</h1><p>' . rv_h($message) . '</p></main></body></html>';
    exit;
}

$token = trim((string) ($_POST['t'] ?? $_GET['t'] ?? ''));
if ($token === '' || !preg_match('/^[a-f0-9]{16,64}$/i', $token)) {
    rv_error_page('Lien de relecture invalide ou incomplet.');
}

try {
    $pdo = md8_db();
    md8_migrate_schema($pdo);
    $stmt = $pdo->prepare('SELECT * FROM md8_reviews WHERE token = ? LIMIT 1');
    $stmt->execute([$token]);
    $review = $stmt->fetch();
} catch (Throwable $e) {
    error_log('MD8 review page error: ' . $e->getMessage());
    rv_error_page('Service momentanément indisponible.');
}

if (!$review) {
    rv_error_page('Ce lien de relecture n’existe pas.');
}
if ($review['closed_at'] !== null) {
    rv_error_page('Cette relecture est clôturée.');
}
if ($review['expires_at'] !== null && strtotime((string) $review['expires_at']) < time()) {
    rv_error_page('Ce lien de relecture a expiré. Demandez un nouveau lien à l’auteur.');
}

$reviewId = (int) $review['id'];

if (($_SERVER['REQUEST_METHOD'] ?? '') === 'POST' && (($_GET['action'] ?? '') === 'comment')) {
    md8_apply_cors();
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    $raw = file_get_contents('php://input');
    $body = [];
    $decoded = json_decode((string) $raw, true);
    if (is_array($decoded)) {
        $body = $decoded;
    } else {
        $body = $_POST;
    }
    $author = trim((string) ($body['author'] ?? ''));
    $message = trim((string) ($body['message'] ?? ''));
    $quote = trim((string) ($body['quote'] ?? ''));
    if ($author === '') {
        http_response_code(400);
        echo json_encode(['ok' => false, 'error' => 'Indiquez le nom du commentateur.'], JSON_UNESCAPED_UNICODE);
        exit;
    }
    if ($message === '') {
        http_response_code(400);
        echo json_encode(['ok' => false, 'error' => 'Écrivez votre commentaire.'], JSON_UNESCAPED_UNICODE);
        exit;
    }
    try {
        $ins = $pdo->prepare('INSERT INTO md8_review_comments (review_id, author, quote, message, proposal, resolved, created_at) VALUES (?, ?, ?, ?, NULL, 0, NOW())');
        $ins->execute([$reviewId, substr($author, 0, 120), $quote !== '' ? substr($quote, 0, 2000) : null, substr($message, 0, 5000)]);
        $id = (int) $pdo->lastInsertId();
        md8_audit($pdo, substr($author, 0, 190), 'review.comment', 'review:' . $reviewId, substr($message, 0, 200));
        echo json_encode([
            'ok' => true,
            'comment' => [
                'id' => $id,
                'author' => substr($author, 0, 120),
                'quote' => $quote !== '' ? substr($quote, 0, 2000) : '',
                'message' => substr($message, 0, 5000),
                'proposal' => '',
                'resolved' => false,
                'createdAt' => time(),
            ],
        ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    } catch (Throwable $e) {
        error_log('MD8 review comment error: ' . $e->getMessage());
        http_response_code(500);
        echo json_encode(['ok' => false, 'error' => 'Enregistrement impossible.'], JSON_UNESCAPED_UNICODE);
    }
    exit;
}

$images = [];
if (!empty($review['images'])) {
    $decoded = json_decode((string) $review['images'], true);
    if (is_array($decoded)) {
        $images = $decoded;
    }
}
$stmt = $pdo->prepare('SELECT * FROM md8_review_comments WHERE review_id = ? ORDER BY created_at DESC, id DESC');
$stmt->execute([$reviewId]);
$comments = [];
foreach ($stmt->fetchAll() as $row) {
    $comments[] = [
        'id' => (int) $row['id'],
        'author' => (string) ($row['author'] ?? ''),
        'quote' => (string) ($row['quote'] ?? ''),
        'message' => (string) ($row['message'] ?? ''),
        'proposal' => (string) ($row['proposal'] ?? ''),
        'resolved' => (bool) $row['resolved'],
        'createdAt' => strtotime((string) $row['created_at']) ?: time(),
    ];
}
$payload = [
    'reviewId' => $reviewId,
    'token' => $token,
    'title' => (string) $review['title'],
    'reviewer' => (string) $review['reviewer'],
    'markdown' => (string) ($review['markdown'] ?? ''),
    'images' => $images,
    'comments' => $comments,
    'actionUrl' => 'review.php?t=' . rawurlencode($token) . '&action=comment',
    'createdAt' => strtotime((string) $review['created_at']) ?: time(),
    'expiresAt' => $review['expires_at'] ? (strtotime((string) $review['expires_at']) ?: null) : null,
];
$json = json_encode($payload, JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
header('Content-Type: text/html; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
?>
<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title><?= rv_h($payload['title']) ?> — Relecture</title>
<link rel="stylesheet" href="review-client.css">
</head>
<body>
<header class="review-head">
  <p class="kicker">Relecture web · ScribeMD 8</p>
  <h1><?= rv_h($payload['title']) ?></h1>
  <p class="meta">Relecture demandée à <strong><?= rv_h($payload['reviewer']) ?></strong> · contenu en lecture seule, commentaires enregistrés sur le serveur<?php if ($payload['expiresAt']): ?> · lien valable jusqu’au <?= rv_h(date('d/m/Y', $payload['expiresAt'])) ?><?php endif; ?></p>
</header>
<main id="review-app">
  <div class="empty">Chargement de la relecture…</div>
</main>
<script id="review-data" type="application/json"><?= $json ?></script>
<script src="review-client.js"></script>
</body>
</html>
