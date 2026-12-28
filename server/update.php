<?php
declare(strict_types=1);
require __DIR__ . '/api_bootstrap.php';

md8_handle_preflight();
md8_require_method('GET');

try {
    $pdo = md8_db();
    md8_migrate_schema($pdo);
    $stmt = $pdo->query('SELECT version, build, notes, download_url, schema_version, activated_at FROM md8_releases WHERE active = 1 ORDER BY id DESC LIMIT 1');
    $release = $stmt->fetch();
    if (!$release) {
        md8_json_response(200, [
            'ok' => true,
            'version' => MD8_API_VERSION,
            'build' => '20261228-cloud',
            'notes' => '',
            'download_url' => '',
            'schema_version' => MD8_SCHEMA_VERSION,
            'published_at' => null,
        ]);
    }
    md8_json_response(200, [
        'ok' => true,
        'version' => (string) $release['version'],
        'build' => (string) $release['build'],
        'notes' => (string) ($release['notes'] ?? ''),
        'download_url' => (string) ($release['download_url'] ?? ''),
        'schema_version' => (int) $release['schema_version'],
        'published_at' => $release['activated_at'],
    ]);
} catch (Throwable $e) {
    error_log('MD8 update error: ' . $e->getMessage());
    md8_json_response(500, ['ok' => false, 'error' => 'Erreur serveur.']);
}
