import assert from 'node:assert/strict';
import {
  isLoginCode, extractLoginToken, loginField, deviceLabelFromUserAgent, formatDeviceDate
} from '../src/js/cloud-auth.js';
import { createCloudClient } from '../src/js/cloud.js';

let failures = 0;
function check(name, fn) {
  try {
    fn();
  } catch (e) {
    failures += 1;
    console.log('FAIL ' + name + ': ' + (e && e.message ? e.message : e));
  }
}

function pureChecks() {
  check('isLoginCode true for hex', () => {
    assert.equal(isLoginCode('A1B2C3D4'), true);
    assert.equal(isLoginCode('a1b2c3d4'), true);
  });
  check('isLoginCode false for others', () => {
    assert.equal(isLoginCode('A1B2C3D'), false);
    assert.equal(isLoginCode('scribemd8://login?token=abc'), false);
    assert.equal(isLoginCode(''), false);
  });
  check('extractLoginToken from scribemd8 link', () => {
    assert.equal(extractLoginToken('scribemd8://login?token=abc123'), 'abc123');
  });
  check('extractLoginToken from https link', () => {
    assert.equal(extractLoginToken('https://x.test/auth?token=abc123&x=1'), 'abc123');
  });
  check('extractLoginToken plain value', () => {
    assert.equal(extractLoginToken('  abc123  '), 'abc123');
  });
  check('loginField code and token', () => {
    assert.deepEqual(loginField('a1b2c3d4'), { code: 'A1B2C3D4' });
    assert.deepEqual(loginField('scribemd8://login?token=abc'), { token: 'scribemd8://login?token=abc' });
  });
  check('device label browser', () => {
    assert.equal(deviceLabelFromUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36', false), 'Chrome · Windows');
  });
  check('device label tauri', () => {
    assert.equal(deviceLabelFromUserAgent('Mozilla/5.0 (X11; Linux x86_64)', true), 'Application de bureau · Linux');
  });
  check('formatDeviceDate', () => {
    assert.ok(formatDeviceDate('2026-12-29 14:30:00').includes('2026'));
    assert.equal(formatDeviceDate(''), '');
  });
}

async function clientChecks() {
  const calls = [];
  const mockFetch = async (url, options) => {
    const body = JSON.parse(options.body || '{}');
    calls.push({ url, options, body });
    if (url.includes('/auth.php?action=request')) {
      return new Response(JSON.stringify({ ok: true, state: 'pending', message: 'Demande en cours' }), { status: 200 });
    }
    if (url.includes('/auth.php?action=exchange')) {
      return new Response(JSON.stringify({ ok: true, token: 'jeton_appareil', user: { id: 1, email: 'a@b.fr' } }), { status: 200 });
    }
    if (url.includes('/devices.php')) {
      if (body.action === 'list') {
        return new Response(JSON.stringify({ ok: true, devices: [{ id: 7, device_id: 'dev_1', current: true, label: 'PC' }] }), { status: 200 });
      }
      if (body.action === 'revoke') return new Response(JSON.stringify({ ok: true }), { status: 200 });
      if (body.action === 'renew') return new Response(JSON.stringify({ ok: true, mail_sent: true, message: 'ok' }), { status: 200 });
    }
    return new Response('{}', { status: 404 });
  };
  const client = createCloudClient({ url: 'https://cloud.test/md8/', token: 'jeton_test', deviceId: 'dev_1' }, mockFetch);
  const requested = await client.requestLoginLink('a@b.fr', 'Alice');
  assert.equal(requested.state, 'pending');
  assert.equal(calls[0].url, 'https://cloud.test/md8/auth.php?action=request');
  assert.equal(calls[0].body.email, 'a@b.fr');
  const exchanged = await client.exchangeLoginLink('a1b2c3d4', 'dev_1', 'PC');
  assert.equal(exchanged.token, 'jeton_appareil');
  assert.equal(calls[1].url, 'https://cloud.test/md8/auth.php?action=exchange');
  assert.equal(calls[1].body.code, 'A1B2C3D4');
  assert.equal(calls[1].body.deviceId, 'dev_1');
  await client.exchangeLoginLink('scribemd8://login?token=abcdef', 'dev_1', 'PC');
  assert.equal(calls[2].body.token, 'scribemd8://login?token=abcdef');
  const list = await client.listDevices();
  assert.equal(list.devices[0].id, 7);
  assert.equal(calls[3].url, 'https://cloud.test/md8/devices.php');
  assert.equal(calls[3].body.action, 'list');
  await client.revokeDevice(7);
  assert.equal(calls[4].body.action, 'revoke');
  await client.renewDevice(7);
  assert.equal(calls[5].body.action, 'renew');
  assert.equal(calls[5].options.headers.Authorization, 'Bearer jeton_test');
}

const mode = process.argv[2] || 'all';
if (mode === 'pure' || mode === 'all') pureChecks();
if (mode === 'client' || mode === 'all') {
  try {
    await clientChecks();
  } catch (e) {
    failures += 1;
    console.log('FAIL client: ' + (e && e.message ? e.message : e));
  }
}
if (failures > 0) {
  console.log('cloud-client: ' + failures + ' FAILURE(S)');
  process.exit(1);
}
console.log('cloud-client: OK');
