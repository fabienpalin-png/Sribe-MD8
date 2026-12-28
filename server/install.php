<?php
declare(strict_types=1);

if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    header('Content-Type: text/plain; charset=utf-8');
    echo "Installation disponible uniquement en ligne de commande.\n";
    exit(1);
}

require __DIR__ . '/api_bootstrap.php';

$email = $argv[1] ?? (string) (getenv('MD8_ADMIN_EMAIL') ?: '');
$password = $argv[2] ?? (string) (getenv('MD8_ADMIN_PASSWORD') ?: '');
if ($email === '' || $password === '') {
    fwrite(STDERR, "Usage : php install.php <email> <mot_de_passe>\n");
    fwrite(STDERR, "Ou variables MD8_ADMIN_EMAIL et MD8_ADMIN_PASSWORD.\n");
    exit(1);
}
$email = strtolower(trim($email));
if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
    fwrite(STDERR, "E-mail invalide.\n");
    exit(1);
}
if (strlen($password) < 10) {
    fwrite(STDERR, "Le mot de passe doit contenir au moins 10 caracteres.\n");
    exit(1);
}

try {
    md8_ensure_secret_file();
    $pdo = md8_db();
    md8_migrate_schema($pdo);
    $hash = password_hash($password, PASSWORD_DEFAULT);
    $stmt = $pdo->prepare(
        "INSERT INTO md8_users (email, password_hash, role, quota_bytes, created_at, updated_at)
         VALUES (?, ?, 'admin', 67108864, NOW(), NOW())
         ON DUPLICATE KEY UPDATE password_hash = VALUES(password_hash), role = 'admin', updated_at = NOW()"
    );
    $stmt->execute([$email, $hash]);
    echo "Installation OK. Compte : " . $email . "\n";
    echo "Tables : md8_users, md8_workspaces. Secret ecrit dans secrets.local.php.\n";
} catch (Throwable $e) {
    fwrite(STDERR, 'Echec installation : ' . $e->getMessage() . "\n");
    exit(1);
}
