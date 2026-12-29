# Plan 003 - Cloud client auth helpers and HTTP methods

Status: DONE

## Goal
Add reusable client-side helpers for magic-link login and device labels, expose request/exchange/device HTTP methods on `createCloudClient()`, and cover both with Node tests.

## Context
- Frontend modules: `src/js/cloud.js` (pure client) and new `src/js/cloud-auth.js`.
- No frontend UI changes in this plan; app.js and index.html are untouched.
- Tests run with Node 26: `node tests/cloud-client.test.mjs`.
- Server contract: `POST auth.php?action=request {email,name}`; `POST auth.php?action=exchange {token|code,deviceId,deviceLabel}`; `POST devices.php {action:'list'|'revoke'|'renew', id?}` with Bearer token.

## Files allowed
- create: `src/js/cloud-auth.js`
- create: `tests/cloud-client.test.mjs`
- modify: `src/js/cloud.js`

## Out of scope
- UI (index.html/app.js), Tauri deep-link protocol, web banner, server files.

## Steps

### [x] Step 1 - Add auth helpers and pure tests

- File: `src/js/cloud-auth.js` (create) and `tests/cloud-client.test.mjs` (create)
- Change: Create `src/js/cloud-auth.js` with:
```js
// ScribeMD 8 - helpers d'authentification cloud (lien unique, appareils).
export function isLoginCode(value) {
  return /^[0-9A-Fa-f]{8}$/.test(String(value == null ? '' : value).trim());
}

export function extractLoginToken(value) {
  const raw = String(value == null ? '' : value).trim();
  if (!raw) return '';
  const match = raw.match(/[?&]token=([^&#]+)/i);
  if (!match) return raw;
  try {
    return decodeURIComponent(match[1]);
  } catch (e) {
    return match[1];
  }
}

export function loginField(value) {
  const raw = String(value == null ? '' : value).trim();
  if (isLoginCode(raw)) return { code: raw.toUpperCase() };
  return { token: raw };
}

export function deviceLabelFromUserAgent(ua, isTauri) {
  const s = String(ua || '');
  let os = 'Appareil';
  if (/Windows/i.test(s)) os = 'Windows';
  else if (/Android/i.test(s)) os = 'Android';
  else if (/iPhone|iPad|iPod/i.test(s)) os = 'iOS';
  else if (/Mac OS X|Macintosh/i.test(s)) os = 'macOS';
  else if (/Linux/i.test(s)) os = 'Linux';
  let browser = 'Navigateur';
  if (/Edg\//i.test(s)) browser = 'Edge';
  else if (/OPR\//i.test(s)) browser = 'Opera';
  else if (/Chrome\//i.test(s)) browser = 'Chrome';
  else if (/Firefox\//i.test(s)) browser = 'Firefox';
  else if (/Safari\//i.test(s)) browser = 'Safari';
  if (isTauri) return 'Application de bureau · ' + os;
  return browser + ' · ' + os;
}

export function formatDeviceDate(value) {
  if (!value) return '';
  const date = new Date(String(value).replace(' ', 'T'));
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleString('fr-FR');
}
```
Create `tests/cloud-client.test.mjs` with:
```js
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
```
- VERIFY: `node tests/cloud-client.test.mjs pure` -> expected: `cloud-client: OK`

### [x] Step 2 - Add magic-link and device methods to cloud client

- File: `src/js/cloud.js` (modify)
- Change: Insert this import immediately before `export function normalizeServerUrl(value) {`:
```js
import { loginField } from './cloud-auth.js';

```
Then insert these methods inside the `client` object, immediately after the closing `},` of `async login(email, password)` and before `async pull(deviceId) {`:
```js
    async requestLoginLink(email, name) {
      const response = await requestJson(base + '/auth.php?action=request', {
        method: 'POST',
        headers: headers({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ email: email || '', name: name || '' })
      });
      const payload = await readJsonResponse(response);
      if (!response.ok || !payload || payload.ok === false) {
        const message = (payload && (payload.error || payload.message)) || ('Demande impossible (HTTP ' + response.status + ').');
        throw cloudError('CLOUD_AUTH', message, { status: response.status, payload: payload });
      }
      return payload;
    },

    async exchangeLoginLink(value, deviceId, deviceLabel) {
      const response = await requestJson(base + '/auth.php?action=exchange', {
        method: 'POST',
        headers: headers({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(Object.assign({ deviceId: deviceId || '', deviceLabel: deviceLabel || '' }, loginField(value)))
      });
      const payload = await readJsonResponse(response);
      if (!response.ok || !payload || payload.ok === false || !payload.token) {
        const message = (payload && (payload.error || payload.message)) || ('Lien invalide ou expiré (HTTP ' + response.status + ').');
        throw cloudError('CLOUD_AUTH', message, { status: response.status, payload: payload });
      }
      return payload;
    },

    async devRequest(action, extra) {
      const response = await requestJson(base + '/devices.php', {
        method: 'POST',
        headers: headers({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(Object.assign({ action: action || 'list' }, extra || {}))
      });
      const payload = await readJsonResponse(response);
      if (!response.ok || !payload || payload.ok === false) {
        const message = (payload && (payload.error || payload.message)) || ('Appareils indisponibles (HTTP ' + response.status + ').');
        throw cloudError('CLOUD_DEVICES', message, { status: response.status, payload: payload });
      }
      return payload;
    },

    async listDevices() {
      return client.devRequest('list');
    },

    async revokeDevice(id) {
      return client.devRequest('revoke', { id: Number(id) });
    },

    async renewDevice(id) {
      return client.devRequest('renew', { id: Number(id) });
    },

```
- VERIFY: `node tests/cloud-client.test.mjs client` -> expected: `cloud-client: OK`

### [x] Step 3 - Run all client auth checks

- File: `tests/cloud-client.test.mjs` (modify, no change needed)
- Change: No source change. Run the full client check suite.
- VERIFY: `node tests/cloud-client.test.mjs` -> expected: `cloud-client: OK`

## Definition of done
- [x] `cloud-auth.js` exposes `isLoginCode`, `extractLoginToken`, `loginField`, `deviceLabelFromUserAgent`, `formatDeviceDate`.
- [x] `createCloudClient` exposes `requestLoginLink`, `exchangeLoginLink`, `listDevices`, `revokeDevice`, `renewDevice`.
- [x] Pure and mocked client tests pass with `cloud-client: OK`.
- [x] Existing tests still pass.

## Blockers
(empty - the executor fills this section)
