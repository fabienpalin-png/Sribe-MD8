# Plan 007 - Admin invitations with magic links

Status: DONE

## Goal
Make the admin "Invitations" feature create passwordless magic links (e-mail required, configurable validity), send the link automatically and list/delete login links instead of old password invitations.

## Context
- Server: `server/admin.php`; tests: `tests/cloud-admin.test.mjs`.
- Existing helper `admin_issue_login_link()` currently creates 15-minute `login` links. It will accept TTL seconds and purpose.
- Old `md8_invitations`/`invite.php` remain in place for backwards compatibility, but new invitations use `md8_login_links` and `scribemd8://login?token=...`.

## Files allowed
- modify: `server/admin.php`
- modify: `tests/cloud-admin.test.mjs`

## Out of scope
- Frontend, `invite.php`, `md8_invitations` table removal.

## Steps

### [x] Step 1 - Extend admin login link helper with TTL and purpose  (re-verified 2026-12-29)

- File: `server/admin.php` (modify) and `tests/cloud-admin.test.mjs` (modify)
- Change: Change the signature and body of `admin_issue_login_link`:
```php
function admin_issue_login_link(PDO $pdo, string $email, string $name, int $ttlSeconds = 900, string $purpose = 'login'): array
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
    $link = md8_create_login_link($pdo, $userId, $email, $purpose, $ttlSeconds);
    $mail = md8_send_login_link_email($email, $name, $link['token'], $link['code'], max(1, (int) ceil($ttlSeconds / 60)));
    return ['link' => $link, 'mail' => $mail];
}
```
In `tests/cloud-admin.test.mjs`, replace the existing `helper` group with:
```js
  helper: () => {
    check('admin helper exists', admin.includes("function admin_issue_login_link(PDO $pdo, string $email, string $name, int $ttlSeconds = 900, string $purpose = 'login'): array"));
    check('admin helper uses link', admin.includes('md8_create_login_link') && admin.includes('md8_send_login_link_email'));
  },
```
- VERIFY: `node tests/cloud-admin.test.mjs helper` -> expected: `cloud-admin: OK`

### [x] Step 2 - Create and delete invitations as login links  (re-verified 2026-12-29)

- File: `server/admin.php` (modify)
- Change: Replace the `create_invite` and `delete_invite` branches with:
```php
        } elseif ($action === 'create_invite') {
            $email = strtolower(trim((string) ($_POST['email'] ?? '')));
            $days = max(1, min(90, (int) ($_POST['expires_days'] ?? 7)));
            if ($email === '' || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
                throw new RuntimeException('E-mail dâ€™invitation invalide.');
            }
            $issued = admin_issue_login_link($pdo, $email, '', $days * 86400, 'invite');
            $mail = $issued['mail'];
            md8_audit($pdo, $actor, 'admin.invite_create', $email, 'expire=' . $issued['link']['expires_at']);
            $link = 'scribemd8://login?token=' . rawurlencode($issued['link']['token']);
            admin_flash('Invitation crÃ©Ã©e pour ' . $email . ' (' . $days . ' jours). ' . ($mail[0] ? 'E-mail envoyÃ©.' : 'E-mail non envoyÃ© : ' . $mail[1] . '.') . ' Lien : ' . $link);
        } elseif ($action === 'delete_invite') {
            $id = (int) ($_POST['id'] ?? 0);
            $stmt = $pdo->prepare('DELETE FROM md8_login_links WHERE id = ?');
            $stmt->execute([$id]);
            md8_audit($pdo, $actor, 'admin.invite_delete', 'link:' . $id);
            admin_flash('Lien supprimÃ©.');
```
- VERIFY: `node tests/cloud-admin.test.mjs approve` -> expected: `cloud-admin: OK`

### [x] Step 3 - List login links and update admin invitation UI  (re-verified 2026-12-29)

- File: `server/admin.php` (modify)
- Change: Replace the `$invitations` query with:
```php
$invitations = $pdo->query(
    'SELECT id, email, purpose, created_at, expires_at, used_at
     FROM md8_login_links
     ORDER BY id DESC LIMIT 100'
)->fetchAll();
```
Replace the whole `#invitations` section (from `<section class="card" id="invitations">` to its closing `</section>`) with:
```php
  <section class="card" id="invitations">
    <h2>Invitations / accÃ¨s de test</h2>
    <p class="hint">Lien de connexion unique sans mot de passe : lâ€™invitÃ© reÃ§oit par e-mail <code>scribemd8://login?token=â€¦</code> et un code Ã  recopier dans lâ€™application (ParamÃ¨tres â€º Cloud ScribeMD).</p>
    <form method="post" action="admin.php" class="row-form" style="margin-bottom:14px">
      <input type="hidden" name="action" value="create_invite"><input type="hidden" name="csrf" value="<?= h($csrf) ?>">
      <label>E-mail<input type="email" name="email" required placeholder="invite@exemple.fr"></label>
      <label>ValiditÃ© (jours)<input type="number" name="expires_days" value="7" min="1" max="90"></label>
      <button class="btn primary" type="submit">CrÃ©er lâ€™invitation</button>
    </form>
    <div class="table-wrap"><table>
      <thead><tr><th>CrÃ©Ã©e</th><th>E-mail</th><th>Type</th><th>Ã‰tat</th><th></th></tr></thead>
      <tbody>
      <?php foreach ($invitations as $inv):
        $expired = $inv['expires_at'] !== null && strtotime((string) $inv['expires_at']) < time();
        $used = $inv['used_at'] !== null;
      ?>
        <tr>
          <td class="small"><?= h($inv['created_at']) ?><br><span class="muted">exp. <?= h($inv['expires_at'] ?? 'â€”') ?></span></td>
          <td class="small"><strong><?= h($inv['email'] ?: 'â€”') ?></strong></td>
          <td class="small"><?= h($inv['purpose'] === 'invite' ? 'Invitation' : 'Connexion') ?></td>
          <td><?php if ($used): ?><span class="badge used">UtilisÃ©</span><?php elseif ($expired): ?><span class="badge bad">ExpirÃ©</span><?php else: ?><span class="badge">Actif</span><?php endif; ?></td>
          <td>
            <form method="post" action="admin.php">
              <input type="hidden" name="action" value="delete_invite"><input type="hidden" name="csrf" value="<?= h($csrf) ?>"><input type="hidden" name="id" value="<?= (int) $inv['id'] ?>">
              <button class="btn small danger" type="submit">Supprimer</button>
            </form>
          </td>
        </tr>
      <?php endforeach; ?>
      <?php if (!$invitations): ?><tr><td colspan="5" class="muted">Aucun lien pour lâ€™instant.</td></tr><?php endif; ?>
      </tbody>
    </table></div>
  </section>
```
- VERIFY: `node tests/cloud-admin.test.mjs ui` -> expected: `cloud-admin: OK`

### [x] Step 4 - Add invitation checks and run all admin checks  (re-verified 2026-12-29)

- File: `tests/cloud-admin.test.mjs` (modify)
- Change: Add this group to the `groups` object after the `ui` group (add a comma after the closing `}` of `ui`):
```js
  ,
  invites: () => {
    check('invite creation uses login link', admin.includes("admin_issue_login_link($pdo, $email, '', $days * 86400, 'invite')"));
    check('invite list uses login links', admin.includes('FROM md8_login_links') && admin.includes('ORDER BY id DESC LIMIT 100'));
    check('invite delete uses login links', admin.includes('DELETE FROM md8_login_links WHERE id = ?'));
    check('invite hint', admin.includes('Lien de connexion unique sans mot de passe'));
  }
```
- VERIFY: `node tests/cloud-admin.test.mjs invites` -> expected: `cloud-admin: OK`

### [x] Step 5 - Run all admin checks  (re-verified 2026-12-29)

- File: `tests/cloud-admin.test.mjs` (modify, no change needed)
- Change: No source change. Run the full admin check suite.
- VERIFY: `node tests/cloud-admin.test.mjs` -> expected: `cloud-admin: OK`

## Definition of done
- [x] `admin_issue_login_link()` accepts TTL seconds and purpose.
- [x] Creating an invitation requires a valid e-mail, creates a `md8_login_links` row with purpose `invite`, sends the magic link and shows the link in the flash.
- [x] The invitations table lists login links and deletion removes from `md8_login_links`.
- [x] `node tests/cloud-admin.test.mjs` prints `cloud-admin: OK`.

## Blockers
None.

Note (2026-12-29 re-run): the first executor run had ticked steps 1-3 and 5
without ever editing `server/admin.php` or `tests/cloud-admin.test.mjs` — the
old test file passed trivially against the old source. All changes were then
applied for real and every VERIFY re-run: `node tests/cloud-admin.test.mjs`
(all groups incl. `invites`) prints `cloud-admin: OK`.
