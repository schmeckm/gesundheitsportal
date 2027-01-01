import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';

// Alle Angaben sind erfunden
test('Profil: Angaben, Profilbild und Vorschlag aus dem Apple-Export', async (t) => {
  const PORT = 4097;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gp-profil-'));
  const env = { PATH: process.env.PATH, DB_PATH: path.join(dir, 't.db'), SCAN_DIR: path.join(dir, 'scans'), PORT: String(PORT), APP_USER: 'test', APP_PASSWORD: 'erstes-passwort', APP_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64') };
  const srv = spawn(process.execPath, ['--import', './test/agreed.mjs', 'src/server.js'], { env, stdio: 'ignore' });
  let db;
  t.after(() => { db?.close(); srv.kill(); fs.rmSync(dir, { recursive: true, force: true }); });
  const base = `http://127.0.0.1:${PORT}`;
  for (let i = 0; i < 300; i++) { try { await fetch(`${base}/healthz`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
  const login = await fetch(`${base}/api/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'test', password: 'erstes-passwort' }) });
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const call = (method, p, body, type = 'application/json') => fetch(base + p, { method, headers: { cookie, ...(body && { 'content-type': type }) }, body });
  const save = async (body) => (await call('PUT', '/api/profile', JSON.stringify(body))).status;
  const profile = async () => (await call('GET', '/api/profile')).json();

  // Angaben: geprüft, ganz oder gar nicht gespeichert, leer löscht
  for (const bad of [{ sex: 'x' }, { blood_type: 'C+' }, { height_cm: 20 }, { sex: 'divers', blood_type: 'O+' }]) assert.equal(await save(bad), 400, JSON.stringify(bad));
  assert.deepEqual(await profile(), {});
  assert.equal(await save({ sex: 'divers', blood_type: 'AB-', height_cm: 170, birth_date: '' }), 200);
  assert.equal(await save({ blood_type: '' }), 200);
  assert.deepEqual(await profile(), { height_cm: '170', sex: 'divers' });

  // Bild: nur mit Anmeldung, nur JPEG, verschlüsselt, ersetzbar, löschbar
  const PHOTO = '/api/profile/photo';
  const jpeg = (text) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.from(text)]);
  assert.equal((await fetch(base + PHOTO)).status, 401);
  assert.equal((await call('GET', PHOTO)).status, 204);
  assert.equal((await call('PUT', PHOTO, Buffer.from('<svg/>'), 'image/jpeg')).status, 400);
  assert.equal((await call('PUT', PHOTO, jpeg('x'), 'image/png')).status, 400);
  assert.equal((await call('PUT', PHOTO, jpeg('x'.repeat(400000)), 'image/jpeg')).status, 413);
  for (const text of ['erstes', 'zweites']) assert.equal((await call('PUT', PHOTO, jpeg(text), 'image/jpeg')).status, 200);
  const got = await call('GET', PHOTO);
  assert.equal(got.headers.get('content-type'), 'image/jpeg');
  assert.deepEqual(Buffer.from(await got.arrayBuffer()), jpeg('zweites'));
  db = new Database(env.DB_PATH);
  const images = db.prepare('SELECT image FROM photos').all();
  assert.equal(images.length, 1);
  assert.equal(images[0].image.includes('zweites'), false);
  assert.deepEqual(await profile(), { height_cm: '170', sex: 'divers' });
  assert.equal((await call('DELETE', PHOTO)).status, 200);
  assert.equal((await call('GET', PHOTO)).status, 204);

  // Apple-Export: nur Abweichendes und Gültiges als Vorschlag, gespeichert wird davon nichts
  const at = '2026-03-01 10:00:00 +0100';
  const rec = (type, value, unit) => `<Record type="HKQuantityTypeIdentifier${type}" sourceName="iPhone" unit="${unit}" startDate="${at}" endDate="${at}" value="${value}"/>\n`;
  const xml = (birth) => `<HealthData locale="de_CH">\n<Me HKCharacteristicTypeIdentifierDateOfBirth="${birth}" HKCharacteristicTypeIdentifierBiologicalSex="HKBiologicalSexFemale" HKCharacteristicTypeIdentifierBloodType="HKBloodTypeAPositive"/>\n${rec('Height', 170, 'cm')}${rec('StepCount', 5, 'count')}</HealthData>\n`;
  const send = async (birth) => (await (await call('POST', '/api/import/apple/file', xml(birth), 'application/octet-stream')).json()).profile;
  assert.deepEqual(await send('1970-01-01'), [
    { key: 'birth_date', value: '1970-01-01', current: null }, { key: 'sex', value: 'weiblich', current: 'divers' }, { key: 'blood_type', value: 'A+', current: null },
  ]);
  assert.deepEqual((await send('2999-01-01')).map((s) => s.key), ['sex', 'blood_type']);
  assert.deepEqual(await profile(), { height_cm: '170', sex: 'divers' });
});
