// Eigene Daten herunterladen, angemeldete Geräte, neue Version suchen. Alle Daten sind erfunden.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

test('Datenexport, Geräte und Suche nach einer neuen Version', async (t) => {
  const PORT = 4134;
  const url = `http://127.0.0.1:${PORT}`;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gp-daten-'));
  let tag = 'v99.1.0';
  const github = http.createServer((req, res) => { res.end(JSON.stringify({ tag_name: tag, body: 'Neues' })); }).listen(4135);
  const env = { PATH: process.env.PATH, DB_PATH: path.join(dir, 't.db'), SCAN_DIR: path.join(dir, 'scans'), PORT: String(PORT), APP_USER: 'anna', APP_PASSWORD: 'passwort-anna', APP_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64'), UPDATE_REPO: 'beispiel/portal', UPDATE_API: 'http://127.0.0.1:4135' };
  const srv = spawn(process.execPath, ['--import', './test/agreed.mjs', 'src/server.js'], { env, stdio: 'ignore' });
  t.after(() => { github.close(); srv.kill(); fs.rmSync(dir, { recursive: true, force: true }); });
  for (let i = 0; i < 300; i++) { try { await fetch(`${url}/healthz`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
  const login = async (agent) => (await fetch(`${url}/api/login`, { method: 'POST', headers: { 'content-type': 'application/json', 'user-agent': agent }, body: JSON.stringify({ username: 'anna', password: 'passwort-anna' }) })).headers.get('set-cookie').split(';')[0];
  const phone = await login('Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) Version/19.0 Mobile/15E148 Safari/604.1');
  const laptop = await login('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140.0 Safari/537.36 Edg/140.0');
  const call = (cookie, method, p, b) => fetch(url + p, { method, headers: { cookie, ...(b && !(b instanceof FormData) && { 'content-type': 'application/json' }) }, body: b instanceof FormData ? b : b && JSON.stringify(b) });

  const list = await (await call(laptop, 'GET', '/api/sessions')).json();
  assert.deepEqual(list.map((s) => [s.label, s.current]).sort(), [['Edge auf Windows', true], ['Safari auf iPhone', false]]);
  await call(laptop, 'POST', `/api/sessions/${list.find((s) => !s.current).id}/delete`, {});
  assert.equal((await call(phone, 'GET', '/api/me')).status, 401);
  const third = await login('');
  await call(laptop, 'POST', '/api/sessions/others', {});
  assert.deepEqual([(await call(third, 'GET', '/api/me')).status, (await call(laptop, 'GET', '/api/me')).status], [401, 200]);

  const fd = new FormData();
  fd.append('file', new Blob(['%PDF-1.4 erfunden'], { type: 'application/pdf' }), 'Blut/wert ä.pdf');
  await call(laptop, 'POST', '/api/documents', fd);
  await call(laptop, 'POST', '/api/questions', { text: 'Meine Frage' });
  await call(laptop, 'POST', '/api/import/devices', { name: 'Testgerät' });
  assert.equal((await call(laptop, 'POST', '/api/my-data/export', { password: 'falsch' })).status, 403);
  const zip = Buffer.from(await (await call(laptop, 'POST', '/api/my-data/export', { password: 'passwort-anna' })).arrayBuffer());
  const file = path.join(dir, 'alles.zip');
  fs.writeFileSync(file, zip);
  // Ein fremdes Programm muss die Datei lesen können
  const check = spawnSync('python3', ['-c', 'import sys,zipfile,json\nz=zipfile.ZipFile(sys.argv[1]);assert z.testzip() is None\nprint(json.dumps({n:z.read(n).decode("utf8") for n in z.namelist()}))', file], { encoding: 'utf8' });
  if (!check.error) {
    const all = JSON.parse(check.stdout);
    assert.equal(all[Object.keys(all).find((n) => n.startsWith('befunde/'))], '%PDF-1.4 erfunden');
    assert.equal(JSON.parse(all['daten/questions.json'])[0].text, 'Meine Frage');
    assert.equal(JSON.parse(all['daten/import_devices.json'])[0].name, 'Testgerät');
    assert.doesNotMatch(check.stdout, /token_hash|stored_path|pass_hash/);
  }

  const update = async () => (await call(laptop, 'POST', '/api/admin/update-check', {})).json();
  assert.equal((await update()).newer, true);
  tag = 'v0.1.0';
  assert.equal((await update()).newer, false);
  tag = 'unsinn';
  assert.ok((await update()).error);
  const system = await (await call(laptop, 'GET', '/api/admin/system')).json();
  assert.ok(system.parts.every((p) => ['gruen', 'gelb', 'rot'].includes(p.level) && p.text));
  assert.ok(system.numbers.memory_mb > 0);
});
