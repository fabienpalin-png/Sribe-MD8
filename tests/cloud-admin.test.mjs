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
