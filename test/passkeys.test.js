import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PORT = 4071;
const URL_ = `http://localhost:${PORT}`;
const sha = (b) => crypto.createHash('sha256').update(b).digest();
const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b; };
const b64 = (b) => Buffer.from(b).toString('base64url');

// Nachgebautes Gerät: erzeugt einen Schlüssel und unterschreibt wie ein Browser mit Fingerabdruck
function device() {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const { x, y } = publicKey.export({ format: 'jwk' });
  const id = crypto.randomBytes(16);
  const cose = Buffer.concat([Buffer.from('a5010203262001215820', 'hex'), Buffer.from(x, 'base64url'), Buffer.from('225820', 'hex'), Buffer.from(y, 'base64url')]);
  const client = (type, challenge, origin) => Buffer.from(JSON.stringify({ type, challenge, origin, crossOrigin: false }));
  let count = 0;
  return {
    id: b64(id),
    register({ challenge, rp }, { origin = URL_, flags = 0x45 } = {}) {
      const auth = Buffer.concat([sha(rp.id), Buffer.from([flags]), u32(0), Buffer.alloc(16), Buffer.from([0, id.length]), id, cose]);
      const att = Buffer.concat([Buffer.from('a363666d74646e6f6e656761747453746d74a068617574684461746158', 'hex'), Buffer.from([auth.length]), auth]);
      return { id: b64(id), rawId: b64(id), type: 'public-key', clientExtensionResults: {}, response: { clientDataJSON: b64(client('webauthn.create', challenge, origin)), attestationObject: b64(att), transports: ['internal'] } };
    },
    login({ challenge, rpId }, { origin = URL_, flags = 0x05, key = privateKey } = {}) {
      const auth = Buffer.concat([sha(rpId), Buffer.from([flags]), u32(++count)]);
      const data = client('webauthn.get', challenge, origin);
      const signature = crypto.sign('sha256', Buffer.concat([auth, sha(data)]), key);
      return { id: b64(id), rawId: b64(id), type: 'public-key', clientExtensionResults: {}, response: { clientDataJSON: b64(data), authenticatorData: b64(auth), signature: b64(signature) } };
    },
  };
}

test('Passkey einrichten, anmelden, missbrauchen und entfernen', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gp-pass-'));
  const env = { PATH: process.env.PATH, DB_PATH: path.join(dir, 't.db'), SCAN_DIR: path.join(dir, 'scans'), PORT: String(PORT), APP_USER: 'anna', APP_PASSWORD: 'passwort-anna', APP_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64') };
  let srv;
  const start = async () => {
    srv = spawn(process.execPath, ['--import', './test/agreed.mjs', 'src/server.js'], { env, stdio: 'ignore' });
    for (let i = 0; i < 300; i++) { try { await fetch(`${URL_}/healthz`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
  };
  // Ein Neustart leert den Zähler der Fehlversuche
  const restart = async () => { await new Promise((r) => { srv.on('close', r); srv.kill(); }); await start(); };
  t.after(() => { srv.kill(); fs.rmSync(dir, { recursive: true, force: true }); });
  await start();

  const post = async (p, body = {}, { cookie = '', origin = URL_ } = {}) => {
    const r = await fetch(URL_ + p, { method: 'POST', headers: { 'content-type': 'application/json', cookie, origin, 'sec-fetch-site': 'same-origin' }, body: JSON.stringify(body) });
    return { status: r.status, cookie: r.headers.get('set-cookie')?.split(';')[0], body: await r.json() };
  };
  const get = async (p, cookie = '') => { const r = await fetch(URL_ + p, { headers: { cookie } }); return { status: r.status, body: await r.json() }; };
  const password = (username, pw) => post('/api/login', { username, password: pw });
  const cookie = (await password('anna', 'passwort-anna')).cookie;
  const laptop = device();

  // Einrichten: nur angemeldet, nur mit Passwort, nur mit Prüfung am Gerät, jede Aufgabe einmal
  assert.deepEqual((await get('/api/passkey')).body, { available: false });
  assert.equal((await post('/api/passkeys/options', { password: 'passwort-anna' })).status, 401);
  assert.equal((await post('/api/passkeys/options', { password: 'falsch' }, { cookie })).status, 403);
  assert.equal((await post('/api/passkeys/options', { password: 'passwort-anna' }, { cookie, origin: 'http://192.168.1.5:3001' })).status, 400);
  const options = async () => (await post('/api/passkeys/options', { password: 'passwort-anna' }, { cookie })).body;
  assert.equal((await post('/api/passkeys', { response: laptop.register(await options(), { flags: 0x41 }) }, { cookie })).status, 400, 'ohne Fingerabdruck');
  assert.equal((await post('/api/passkeys', { response: laptop.register({ ...(await options()), challenge: b64(crypto.randomBytes(32)) }) }, { cookie })).status, 400, 'fremde Aufgabe');
  const o = await options();
  assert.equal(o.authenticatorSelection.userVerification, 'required');
  const reg = laptop.register(o);
  const added = await post('/api/passkeys', { response: reg, name: 'Laptop' }, { cookie });
  assert.deepEqual(added.body.map((k) => [k.name, k.rp_id]), [['Laptop', 'localhost']]);
  assert.equal((await post('/api/passkeys', { response: reg }, { cookie })).status, 400, 'zweimal');
  assert.deepEqual((await options()).excludeCredentials.map((c) => c.id), [laptop.id]);
  assert.deepEqual((await get('/api/passkey')).body, { available: true });

  // Anmelden, ohne dass die Seite verrät, wem der Passkey gehört
  const ask = async () => (await post('/api/passkey/options')).body;
  assert.equal((await ask()).allowCredentials, undefined);
  const answer = laptop.login(await ask());
  const ok = await post('/api/passkey/login', answer);
  assert.deepEqual(ok.body, { username: 'anna', account: 1, person: 1, owner: true, admin: true, must_change: false, records: [{ id: 1, name: 'anna', own: true }], requests: 0, care: false, country: null, notice: true, ask_ai: false });
  assert.equal((await get('/api/documents', ok.cookie)).status, 200);

  // Abgelehnt: wiederholt, falsche Seite, ohne Prüfung am Gerät, falscher Schlüssel, unbekanntes Gerät
  const refused = async (body, opt) => { const r = await post('/api/passkey/login', body, opt); assert.equal(r.status, 401); assert.equal(r.cookie, undefined); };
  await refused(answer);
  await refused(laptop.login(await ask(), { origin: 'https://betrug.example' }), { origin: 'https://betrug.example' });
  await refused(laptop.login(await ask(), { flags: 0x01 }));
  await restart();
  await refused(laptop.login(await ask(), { key: crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey }));
  await refused(device().login(await ask()));
  await refused({});
  await refused(laptop.register(await options()));
  // Aufgabe aus dem Einrichten taugt nicht zum Anmelden
  await refused(laptop.login({ challenge: (await options()).challenge, rpId: 'localhost' }));
  assert.equal((await post('/api/passkey/login', laptop.login(await ask()))).status, 429, 'gesperrt nach fünf Fehlversuchen');
  await restart();

  // Das Passwort gilt weiter. Entfernt heisst: kein Zugang mehr, auch nicht für fremde Konten.
  assert.equal((await password('anna', 'passwort-anna')).status, 200);
  const berta = (await post('/api/accounts', { username: 'berta' }, { cookie })).body;
  const b = (await password('berta', berta.password)).cookie;
  await post('/api/password', { current: berta.password, next: 'passwort-berta' }, { cookie: b });
  assert.deepEqual((await get('/api/passkeys', b)).body, []);
  assert.equal((await post('/api/passkeys/1/delete', {}, { cookie: b })).status, 404);
  assert.deepEqual((await post('/api/passkeys/1/delete', {}, { cookie })).body, []);
  await refused(laptop.login(await ask()));

  // Setzt Anna Bertas Passwort zurück, ist auch Bertas Passkey weg
  const phone = device();
  const bo = (await post('/api/passkeys/options', { password: 'passwort-berta' }, { cookie: b })).body;
  assert.equal((await post('/api/passkeys', { response: phone.register(bo) }, { cookie })).status, 400, 'Aufgabe gehört Berta');
  const bo2 = (await post('/api/passkeys/options', { password: 'passwort-berta' }, { cookie: b })).body;
  assert.equal((await post('/api/passkeys', { response: phone.register(bo2) }, { cookie: b })).status, 200);
  assert.equal((await post('/api/passkey/login', phone.login(await ask()))).body.username, 'berta');
  await post('/api/accounts/2/reset', { password: 'passwort-anna' }, { cookie });
  await refused(phone.login(await ask()));
});
