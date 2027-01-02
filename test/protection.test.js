import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { addressKey, attemptLimiter, isForeign } from '../src/protection.js';

test('Adressen: IPv4 einzeln, IPv6 nach /64-Netz', () => {
  assert.equal(addressKey('::ffff:10.0.0.7'), '10.0.0.7');
  assert.equal(addressKey('2001:db8:1:2:aaaa::1'), addressKey('2001:db8:1:2::9'));
  assert.notEqual(addressKey('2001:db8:1:2::1'), addressKey('2001:db8:1:3::1'));
  assert.equal(addressKey('::1'), '0:0:0:0');
  assert.equal(addressKey(undefined), '');
});

test('Begrenzung zählt vorab, nimmt zurück und läuft ab', () => {
  let t = 0;
  const l = attemptLimiter({ max: 2, windowMs: 100, now: () => t });
  const undo = l.take('a');
  assert.ok(l.take('a'));
  assert.equal(l.take('a'), null);
  assert.equal(l.full('b'), false);
  undo();
  assert.ok(l.take('a'));
  t = 101;
  assert.equal(l.full('a'), false);
});

test('Fremde Seiten werden erkannt', () => {
  const of = (headers) => isForeign({ headers: { host: 'localhost:3001', ...headers } });
  assert.equal(of({}), false);
  assert.equal(of({ 'sec-fetch-site': 'same-origin' }), false);
  assert.equal(of({ 'sec-fetch-site': 'same-site', origin: 'http://localhost:3000' }), true);
  assert.equal(of({ origin: 'http://localhost:3001' }), false);
  assert.equal(of({ origin: 'http://localhost:3000' }), true);
  assert.equal(of({ origin: 'null' }), true);
});

const PASSWORD = 'erstes-passwort';
async function portal(t, port, extra = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gp-schutz-'));
  const env = {
    PATH: process.env.PATH, DB_PATH: path.join(dir, 't.db'), SCAN_DIR: path.join(dir, 'scans'), PORT: String(port),
    APP_USER: 'test', APP_PASSWORD: PASSWORD, APP_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64'), ...extra,
  };
  const srv = spawn(process.execPath, ['--import', './test/agreed.mjs', 'src/server.js'], { env, stdio: 'ignore' });
  t.after(() => { srv.kill(); fs.rmSync(dir, { recursive: true, force: true }); });
  const url = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 300; i++) { try { await fetch(`${url}/healthz`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
  return {
    get: (p, headers) => fetch(url + p, { headers }),
    post: (p, body, headers) => fetch(url + p, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) }),
    login: (password, headers, username = 'test') => fetch(`${url}/api/login`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify({ username, password }) }),
  };
}

test('Kopfzeilen, kein Zwischenspeichern, fremde Seiten dürfen nicht schreiben', async (t) => {
  const p = await portal(t, 4082);
  const page = await p.get('/chronologie.html');
  const script = (await page.text()).match(/<script>([\s\S]*?)<\/script>/)[1].replace(/\r\n/g, '\n');
  const csp = page.headers.get('content-security-policy');
  assert.ok(csp.includes(`'sha256-${crypto.createHash('sha256').update(script).digest('base64')}'`), 'das Skript der Druckseite ist erlaubt');
  assert.doesNotMatch(csp, /script-src[^;]*unsafe-inline/);
  assert.match(csp, /frame-src 'self' blob:/);
  assert.equal(page.headers.get('x-frame-options'), 'SAMEORIGIN');
  assert.equal(page.headers.get('x-powered-by'), null);
  assert.equal(page.headers.get('strict-transport-security'), null, 'ohne https kein HSTS');

  const cookie = (await p.login(PASSWORD)).headers.get('set-cookie');
  assert.doesNotMatch(cookie, /Secure/);
  const data = await p.get('/api/chronology', { cookie: cookie.split(';')[0] });
  assert.equal(data.status, 200);
  assert.equal(data.headers.get('cache-control'), 'private, no-store');

  const value = { parameter: 'Testwert', value: '1', measured_on: '2026-01-01' };
  const own = { cookie: cookie.split(';')[0], 'sec-fetch-site': 'same-origin' };
  assert.equal((await p.post('/api/values', value, { ...own, 'sec-fetch-site': 'same-site' })).status, 403);
  assert.equal((await p.post('/api/values', value, own)).status, 200);
});

test('Hinter einem Proxy zählt die echte Adresse, und das Cookie ist nur für https', async (t) => {
  const p = await portal(t, 4083, { TRUST_PROXY: '1' });
  const from = (ip) => ({ 'x-forwarded-for': ip, 'x-forwarded-proto': 'https' });
  // Auch gleichzeitige Versuche kommen nicht über die Grenze
  const all = await Promise.all(Array.from({ length: 12 }, () => p.login('falsch', from('10.0.0.1'))));
  assert.equal(all.filter((r) => r.status === 401).length, 5);
  assert.equal(all.filter((r) => r.status === 429).length, 7);
  const ok = await p.login(PASSWORD, from('10.0.0.2'));
  assert.equal(ok.status, 200, 'andere Personen sind nicht ausgesperrt');
  assert.match(ok.headers.get('set-cookie'), /Secure/);
  assert.match(ok.headers.get('strict-transport-security'), /max-age/);
});

test('Ohne TRUST_PROXY lässt sich die Sperre nicht mit gefälschten Adressen umgehen', async (t) => {
  const p = await portal(t, 4084);
  for (let i = 0; i < 5; i++) assert.equal((await p.login('falsch', { 'x-forwarded-for': `10.0.0.${i}` })).status, 401);
  assert.equal((await p.login(PASSWORD, { 'x-forwarded-for': '10.0.0.99' })).status, 429);
});

test('Start prüft TRUST_PROXY und die Länge des ersten Passworts', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gp-schutz-'));
  const r = spawnSync(process.execPath, ['src/server.js'], {
    env: { PATH: process.env.PATH, DB_PATH: path.join(dir, 't.db'), APP_USER: 'a', APP_PASSWORD: 'kurz', TRUST_PROXY: 'ja', APP_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64') },
    encoding: 'utf8', timeout: 10000,
  });
  fs.rmSync(dir, { recursive: true, force: true });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /TRUST_PROXY/);
  assert.match(r.stderr, /APP_PASSWORD braucht/);
});
