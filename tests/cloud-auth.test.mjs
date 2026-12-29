import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => {
  const p = path.join(root, rel);
  return fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : '';
};
const bootstrap = read('server/api_bootstrap.php');
const auth = read('server/auth.php');
const devices = read('server/devices.php');
const schema = read('server/schema.sql');

let failures = 0;
const check = (name, ok) => { if (!ok) { failures += 1; console.log('FAIL ' + name); } };

const groups = {
  schema: () => {
    check('table login_links in bootstrap', bootstrap.includes('CREATE TABLE IF NOT EXISTS md8_login_links'));
    check('table login_links in schema', schema.includes('CREATE TABLE IF NOT EXISTS md8_login_links'));
  },
  helpers: () => {
    check('login link helpers', bootstrap.includes('function md8_create_login_link') && bootstrap.includes("hash('sha256', $token)") && bootstrap.includes("hash('sha256', $code)"));
    check('login link db time', bootstrap.includes('DATE_ADD(NOW(), INTERVAL'));
    check('extract token helper', bootstrap.includes('function md8_extract_login_token') && bootstrap.includes('?&]token='));
    check('login email helper', bootstrap.includes('function md8_send_login_link_email') && bootstrap.includes('scribemd8://login?token='));
  },
  register: () => {
    check('register device helper', bootstrap.includes('function md8_register_device'));
  },
  consume: () => {
    check('consume login link', bootstrap.includes('function md8_consume_login_link') && bootstrap.includes('used_at IS NULL') && bootstrap.includes('expires_at > NOW()'));
  },
  token: () => {
    check('device token claim', bootstrap.includes("md8_token_issue(int $userId, string $email, string $deviceId = '')") && bootstrap.includes("$payload['dev']"));
    check('device revocation check', bootstrap.includes("$payload['dev']") && bootstrap.includes('Appareil revoque.') && bootstrap.includes('revoked_at IS NULL'));
  },
  request: () => {
    check('auth request action', auth.includes("action === 'request'") && auth.includes('md8_access_requests'));
    check('auth generic message', auth.includes('Demande en cours de validation par l'));
    const start = auth.indexOf("action === 'request'");
    const end = auth.indexOf("if ($action !== 'login')");
    const block = auth.slice(start, end > start ? end : undefined);
    check('auth request has no password', !block.includes('password'));
  },
  exchange: () => {
    check('auth exchange action', auth.includes("action === 'exchange'") && auth.includes('md8_consume_login_link') && auth.includes('md8_token_issue'));
    check('auth exchange rate limit', auth.includes('auth.link_exchange_failed') && auth.includes('INTERVAL 15 MINUTE') && auth.includes('Trop de tentatives'));
    check('password login disabled', !auth.includes('password_verify') && auth.includes('Connexion par mot de passe'));
  },
  devices: () => {
    check('devices actions', devices.includes("action === 'list'") && devices.includes("action === 'revoke'") && devices.includes("action === 'renew'") && devices.includes('md8_send_login_link_email'));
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
  console.log('cloud-auth: ' + failures + ' FAILURE(S)');
  process.exit(1);
}
console.log('cloud-auth: OK');
