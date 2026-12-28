<?php
declare(strict_types=1);

require __DIR__ . '/api_bootstrap.php';

function inv_h(mixed $value): string
{
    return htmlspecialchars((string) $value, ENT_QUOTES, 'UTF-8');
}

function inv_server_url(): string
{
    $https = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off');
    $scheme = $https ? 'https' : 'http';
    $host = (string) ($_SERVER['HTTP_HOST'] ?? 'localhost');
    $dir = rtrim(str_replace('\\', '/', dirname((string) ($_SERVER['SCRIPT_NAME'] ?? '/'))), '/');
    return $scheme . '://' . $host . $dir;
}

$code = trim((string) ($_POST['code'] ?? $_GET['code'] ?? ''));
$invite = null;
$error = '';
$success = '';
$pdo = null;

try {
    $pdo = md8_db();
    md8_migrate_schema($pdo);
    if ($code !== '') {
        $stmt = $pdo->prepare('SELECT * FROM md8_invitations WHERE code = ? LIMIT 1');
        $stmt->execute([$code]);
        $invite = $stmt->fetch() ?: null;
    }
} catch (Throwable $e) {
    error_log('MD8 invite db error: ' . $e->getMessage());
    $error = 'Service momentanément indisponible.';
}

$state = 'invalid';
if ($invite) {
    if ($invite['used_at'] !== null) {
        $state = 'used';
    } elseif ($invite['expires_at'] !== null && strtotime((string) $invite['expires_at']) < time()) {
        $state = 'expired';
    } else {
        $state = 'valid';
    }
}

if ($pdo && $state === 'valid' && ($_SERVER['REQUEST_METHOD'] ?? '') === 'POST' && ($_POST['action'] ?? '') === 'register') {
    $email = strtolower(trim((string) ($_POST['email'] ?? '')));
    $forcedEmail = trim((string) ($invite['email'] ?? ''));
    if ($forcedEmail !== '') {
        $email = strtolower($forcedEmail);
    }
    $password = (string) ($_POST['password'] ?? '');
    $confirm = (string) ($_POST['password_confirm'] ?? '');
    try {
        if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
            throw new RuntimeException('Adresse e-mail invalide.');
        }
        if (strlen($password) < 10) {
            throw new RuntimeException('Le mot de passe doit contenir au moins 10 caractères.');
        }
        if ($password !== $confirm) {
            throw new RuntimeException('Les deux mots de passe ne correspondent pas.');
        }
        $check = $pdo->prepare('SELECT id FROM md8_users WHERE email = ? LIMIT 1');
        $check->execute([$email]);
        if ($check->fetch()) {
            throw new RuntimeException('Un compte existe déjà avec cette adresse e-mail.');
        }
        $pdo->beginTransaction();
        $ins = $pdo->prepare('INSERT INTO md8_users (email, password_hash, role, quota_bytes, created_at, updated_at) VALUES (?, ?, \'user\', 67108864, NOW(), NOW())');
        $ins->execute([$email, password_hash($password, PASSWORD_DEFAULT)]);
        $userId = (int) $pdo->lastInsertId();
        $upd = $pdo->prepare('UPDATE md8_invitations SET used_at = NOW(), used_by = ? WHERE id = ? AND used_at IS NULL');
        $upd->execute([$userId, (int) $invite['id']]);
        if ($upd->rowCount() !== 1) {
            $pdo->rollBack();
            throw new RuntimeException('Cette invitation a déjà été utilisée.');
        }
        $pdo->commit();
        md8_audit($pdo, $email, 'invite.accept', 'invite:' . $invite['id'], 'compte cree user:' . $userId);
        $success = 'Votre compte est créé. Dans ScribeMD 8, ouvrez Paramètres › Réglage serveur, saisissez l’adresse « ' . inv_server_url() . ' », l’e-mail « ' . $email . ' » et votre mot de passe, puis cliquez sur Se connecter.';
        $state = 'done';
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        $error = $e->getMessage();
    }
}
?>
<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Invitation — ScribeMD 8</title>
<style>
*{box-sizing:border-box}body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#f3eee5;color:#24201a;font-family:system-ui,-apple-system,sans-serif;padding:20px}
.card{width:min(460px,100%);background:#fffdf8;border:1px solid #ddd4c4;border-radius:16px;padding:24px;box-shadow:0 22px 50px -28px rgba(35,27,17,.5)}
.kicker{margin:0 0 4px;font-size:11px;letter-spacing:.14em;text-transform:uppercase;color:#8a8072}h1{margin:0 0 8px;font-family:Georgia,serif;font-size:22px}p{font-size:12.5px;color:#5f574c;line-height:1.55}
label{display:block;font-size:11px;color:#6f665a;margin:10px 0 4px}input{width:100%;height:36px;border:1px solid #d9cfbf;border-radius:8px;padding:0 10px;font:inherit;background:#fff}
button{width:100%;height:38px;margin-top:16px;border:0;border-radius:9px;background:#9c4a2c;color:#fff;font:inherit;font-weight:650;cursor:pointer}
.flash{padding:10px 12px;border-radius:8px;font-size:12px;margin-bottom:10px;line-height:1.5}.flash.error{background:#fbe8e2;color:#8c3b20;border:1px solid #e6bfb2}.flash.ok{background:#edf4e9;color:#36502c;border:1px solid #c9d6c1}
.server{font-family:ui-monospace,Consolas,monospace;font-size:11px;background:#f1ebdf;padding:2px 5px;border-radius:4px;word-break:break-all}
</style>
</head>
<body>
<main class="card">
  <p class="kicker">ScribeMD 8 · Invitation</p>
  <h1>Créer votre compte</h1>
  <?php if ($error !== ''): ?><div class="flash error"><?= inv_h($error) ?></div><?php endif; ?>
  <?php if ($success !== ''): ?>
    <div class="flash ok"><?= inv_h($success) ?></div>
    <p class="small">Adresse du serveur : <span class="server"><?= inv_h(inv_server_url()) ?></span></p>
  <?php elseif ($state === 'valid'): ?>
    <p>Vous avez reçu un accès de test à ScribeMD Cloud. Choisissez votre mot de passe (10 caractères minimum).</p>
    <form method="post" action="invite.php">
      <input type="hidden" name="action" value="register">
      <input type="hidden" name="code" value="<?= inv_h($code) ?>">
      <label for="email">Adresse e-mail</label>
      <input id="email" name="email" type="email" required autocomplete="username" value="<?= inv_h(($invite['email'] ?: ($_POST['email'] ?? ''))) ?>"<?= !empty($invite['email']) ? ' readonly' : '' ?>>
      <label for="password">Mot de passe (10 caractères minimum)</label>
      <input id="password" name="password" type="password" required minlength="10" autocomplete="new-password">
      <label for="password_confirm">Confirmer le mot de passe</label>
      <input id="password_confirm" name="password_confirm" type="password" required minlength="10" autocomplete="new-password">
      <button type="submit">Créer mon compte</button>
    </form>
    <p style="margin-top:12px">Serveur : <span class="server"><?= inv_h(inv_server_url()) ?></span></p>
  <?php else: ?>
    <?php if ($state === 'used'): ?>
      <div class="flash error">Cette invitation a déjà été utilisée.</div>
    <?php elseif ($state === 'expired'): ?>
      <div class="flash error">Cette invitation a expiré. Demandez un nouveau lien de test.</div>
    <?php elseif ($error === ''): ?>
      <div class="flash error">Lien d’invitation invalide.</div>
    <?php endif; ?>
  <?php endif; ?>
</main>
</body>
</html>
