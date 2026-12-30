import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const app = read('src/js/app.js');
const html = read('src/index.html');
const css = read('src/app.css');

let failures = 0;
const check = (name, ok) => { if (!ok) { failures += 1; console.log('FAIL ' + name); } };

function syntaxCheck() {
  const res = spawnSync(process.execPath, ['--check', path.join(root, 'src/js/app.js')], { encoding: 'utf8' });
  check('app.js syntax', res.status === 0);
  if (res.status !== 0) console.log((res.stderr || '').trim());
}

const groups = {
  constants: () => {
    check('auth helpers import', app.includes("import { deviceLabelFromUserAgent, formatDeviceDate } from './cloud-auth.js?v=8.0.3i';"));
    check('beta url updated', app.includes("const OVH_BETA_SERVER_URL = 'https://arts-vivants.fr/MD8-Cloud';"));
    check('beta url migration', app.includes("cfg.url === 'https://arts-vivants.fr/jeux/MD8-Cloud'"));
    check('cloud state fields', app.includes('cloudDevices: []') && app.includes('cloudDevicesError:'));
    check('pending config default', app.includes('pendingRequest: false'));
  },
  render: () => {
    check('render request button', app.includes("const requestBtn = $('cloud-request-link-btn');") && app.includes('Redemander un lien de connexion'));
    check('render login field', app.includes("const loginField = $('cloud-login-field');"));
    check('render pending message', app.includes('Demande en cours de validation par l'));
    check('render devices call', app.includes('renderCloudDevices();'));
  },
  devices: () => {
    check('render devices function', app.includes('function renderCloudDevices()'));
    check('refresh devices function', app.includes('async function cloudRefreshDevices()'));
    check('list devices call', app.includes('client.listDevices()'));
    check('device actions labels', app.includes('Renouveler le lien') && app.includes('Révoquer'));
  },
  deviceAction: () => {
    check('device action function', app.includes('async function cloudDeviceAction('));
    check('device action uses api', app.includes('client.renewDevice(') && app.includes('client.revokeDevice('));
    check('device action confirm dialog', app.includes('confirmDialog('));
  },
  auth: () => {
    check('request link function', app.includes('async function requestCloudLink()'));
    check('connect uses exchange', app.includes('client.exchangeLoginLink(') && app.includes('deviceLabelFromUserAgent('));
    check('old password removed', !app.includes('cloud-password') && !app.includes('requestCloudAccess'));
    check('pending status cleared', app.includes('pendingRequest = false'));
  },
  events: () => {
    check('request link listener', app.includes("$('cloud-request-link-btn')"));
    check('login link listener', app.includes("$('cloud-login-link')"));
    check('device action listener', app.includes('data-cloud-device-action'));
    check('initial devices refresh', app.includes('cloudRefreshDevices();'));
  },
  html: () => {
    check('request button in html', html.includes('id="cloud-request-link-btn"'));
    check('login link input in html', html.includes('id="cloud-login-link"'));
    check('devices list in html', html.includes('id="cloud-device-list"') && html.includes('id="cloud-devices-block"'));
    check('password input removed', !html.includes('cloud-password'));
    check('device styles', css.includes('.cloud-device-item'));
  }
};

const order = ['constants', 'render', 'devices', 'deviceAction', 'auth', 'events', 'html'];
const mode = process.argv[2] || 'all';
if (mode === 'all') {
  syntaxCheck();
  for (const key of order) groups[key]();
} else {
  const idx = order.indexOf(mode);
  if (idx < 0) {
    console.log('unknown mode: ' + mode);
    process.exit(2);
  }
  syntaxCheck();
  for (let i = 0; i <= idx; i++) groups[order[i]]();
}
if (failures > 0) {
  console.log('cloud-ui: ' + failures + ' FAILURE(S)');
  process.exit(1);
}
console.log('cloud-ui: OK');
