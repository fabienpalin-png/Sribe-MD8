<?php
declare(strict_types=1);
require __DIR__ . '/api_bootstrap.php';

md8_handle_preflight();
md8_require_method('GET');

try {
    $pdo = md8_db();
    $pdo->query('SELECT 1');
    md8_json_response(200, [
        'ok' => true,
        'server' => md8_instance_name(),
        'version' => MD8_API_VERSION,
        'build' => '20261228-cloud',
        'db' => true,
    ]);
} catch (Throwable $e) {
    error_log('MD8 health error: ' . $e->getMessage());
    md8_json_response(503, [
        'ok' => false,
        'server' => md8_instance_name(),
        'version' => MD8_API_VERSION,
        'build' => '20261228-cloud',
        'db' => false,
    ]);
}
