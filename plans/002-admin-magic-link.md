# Plan 002 - Admin console sends magic links

Status: DONE

## Goal
Update the admin console so approving an access request creates/reuses the user, generates a unique login link, sends it automatically by e-mail and regenerates it on resend. Add static checks for this behaviour.

## Context
- Server files: `server/admin.php` and existing `server/api_bootstrap.php` helpers `md8_create_login_link()` and `md8_send_login_link_email()`.
- Tests run with Node 26; no PHP locally.
- Existing admin login stays password-protected; only application accounts become passwordless.
- Do not touch the frontend, `server/auth.php`, `server/devices.php` or `server/api_bootstrap.php`.

## Files allowed
- create: `tests/cloud-admin.test.mjs`
- modify: `server/admin.php`

## Out of scope
- Frontend app, Tauri, `invite.php` password page, `create_invite` UI rework.

## Steps

### [x] Step 1 - Add admin login-link helper and test runner

- File: `server/admin.php` (modify) and `tests/cloud-admin.test.mjs` (create)
- Change: In `server/admin.php`, insert this function immediately before the line `// Actions POST authentifiees`:
```php
function admin_issue_login_link(PDO $pdo, string $email, string $name): array
{
    $email = strtolower(trim($email));
    if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
        throw new RuntimeException('Adresse e-mail invalide.');
    }
    $stmt = $pdo->prepare('SELECT id FROM md8_users WHERE email = ? LIMIT 1');
    $stmt->execute([$email]);
    $user = $stmt->fetch();
    if ($user) {
        $userId = (int) $user['id'];
    } else {
        $ins = $pdo->prepare('INSERT INTO md8_users (email, password_hash, role, quota_bytes, created_at, updated_at) VALUES (?, ?, \'user\', 67108864, NOW(), NOW())');
        $ins->execute([$email, password_hash(bin2hex(random_bytes(32)), PASSWORD_DEFAULT)]);
        $userId = (int) $pdo->lastInsertId();
    }
    $link = md8_create_login_link($pdo, $userId, $email, 'login', 900);
    $mail = md8_send_login_link_email($email, $name, $link['token'], $link['code'], 15);
    return ['link' => $link, 'mail' => $mail];
}
```
Then create `tests/cloud-admin.test.mjs` with this content:
```js
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const adminPath = path.join(root, 'server/admin.php');
const admin = fs.existsSync(adminPath) ? fs.readFileSync(adminPath, 'utf8') : '';

let failures = 0;
const check = (name, ok) => { if (!ok) { failures += 1; console.log('FAIL ' + name); } };

const groups = {
  helper: () => {
    check('admin helper exists', admin.includes('function admin_issue_login_link(PDO $pdo, string $email, string $name): array'));
    check('admin helper uses link', admin.includes('md8_create_login_link') && admin.includes('md8_send_login_link_email'));
  },
  approve: () => {
    check('admin approval creates link', admin.includes("admin_issue_login_link($pdo, (string) $req['email'], (string) ($req['name'] ?? ''))"));
    check('admin approval audit kept', admin.includes("admin.request_approve"));
  },
  resend: () => {
    check('admin resend creates link', admin.includes("admin_issue_login_link($pdo, (string) $row['email'], (string) ($row['name'] ?? ''))"));
    check('admin resend email kept', admin.includes("admin.request_resend_email"));
  },
  ui: () => {
    check('admin UI hint', admin.includes('Approuver envoie automatiquement un lien de connexion unique'));
    check('admin UI button', admin.includes('Renvoyer le lien'));
  }
};

const mode = process.argv[2] || 'all';
if (mode === 'all') {
  for (const key of Object.keys(groups)) groups[key]();
} else if (groups[mode]) {
  groups[mode]();
} else {
  console.log('unknown mode: ' + mode);
  process.exit(2);
}
if (failures > 0) {
  console.log('cloud-admin: ' + failures + ' FAILURE(S)');
  process.exit(1);
}
console.log('cloud-admin: OK');
```
- VERIFY: `node tests/cloud-admin.test.mjs helper` -> expected: `cloud-admin: OK`

### [x] Step 2 - Send login link on request approval

- File: `server/admin.php` (modify)
- Change: In the `elseif ($action === 'approve_request' || $action === 'reject_request')` block, replace the entire `else { ... }` branch (the code that starts with `$code = bin2hex(random_bytes(16));` and ends with the `admin_flash('Demande approuvée. Invitation (14 jours) : ...` line) with:
```php
            } else {
                $issued = admin_issue_login_link($pdo, (string) $req['email'], (string) ($req['name'] ?? ''));
                $upd = $pdo->prepare("UPDATE md8_access_requests SET status = 'approved', handled_by = ?, handled_at = NOW() WHERE id = ?");
                $upd->execute([$adminId, $id]);
                md8_audit($pdo, $actor, 'admin.request_approve', 'request:' . $id, (string) $req['email']);
                $mail = $issued['mail'];
                admin_flash('Demande approuvée. Lien de connexion envoyé à ' . $req['email'] . ($mail[0] ? '.' : ' — e-mail non envoyé : ' . $mail[1] . ' (configurez mail.local.php).'));
            }
```
- VERIFY: `node tests/cloud-admin.test.mjs approve` -> expected: `cloud-admin: OK`

### [x] Step 3 - Regenerate login link on resend

- File: `server/admin.php` (modify)
- Change: Replace the entire `elseif ($action === 'resend_invite_email') { ... }` branch with:
```php
        } elseif ($action === 'resend_invite_email') {
            $id = (int) ($_POST['id'] ?? 0);
            $stmt = $pdo->prepare('SELECT name, email FROM md8_access_requests WHERE id = ? LIMIT 1');
            $stmt->execute([$id]);
            $row = $stmt->fetch();
            if (!$row) {
                throw new RuntimeException('Demande introuvable.');
            }
            $issued = admin_issue_login_link($pdo, (string) $row['email'], (string) ($row['name'] ?? ''));
            $mail = $issued['mail'];
            md8_audit($pdo, $actor, 'admin.request_resend_email', 'request:' . $id, (string) $row['email']);
            admin_flash($mail[0] ? 'Nouveau lien envoyé à ' . $row['email'] . '.' : 'E-mail non envoyé : ' . $mail[1] . '.');
```
- VERIFY: `node tests/cloud-admin.test.mjs resend` -> expected: `cloud-admin: OK`

### [x] Step 4 - Update admin request wording

- File: `server/admin.php` (modify)
- Change: In the `#demandes` section, replace the hint text `Demandes envoyées depuis le mini-site OVH (<code>request.php</code>). Approuver crée une invitation de 14 jours avec l’e-mail du demandeur.` with `Demandes envoyées depuis le mini-site ou l'application. Approuver envoie automatiquement un lien de connexion unique (15 min) à l’adresse du demandeur.` Then replace the button label `Renvoyer l’e-mail` with `Renvoyer le lien`.
- VERIFY: `node tests/cloud-admin.test.mjs ui` -> expected: `cloud-admin: OK`

### [x] Step 5 - Run all cloud-admin checks

- File: `tests/cloud-admin.test.mjs` (modify, no change needed)
- Change: No source change. Run the full admin check suite.
- VERIFY: `node tests/cloud-admin.test.mjs` -> expected: `cloud-admin: OK`

## Definition of done
- [ ] `admin_issue_login_link()` creates the user when missing, creates a 15-minute login link and sends it by e-mail.
- [ ] Approving a request calls `admin_issue_login_link()` and no longer creates a 14-day password invitation.
- [ ] Resending a request generates and sends a new login link.
- [ ] Admin request hint and button labels reflect magic-link sending.
- [ ] `node tests/cloud-admin.test.mjs` prints `cloud-admin: OK`.

## Blockers
(empty - the executor fills this section)
