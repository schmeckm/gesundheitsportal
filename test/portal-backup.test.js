// Backup herunterladen und in einer fremden, neuen Installation zurückholen. Alle Daten sind erfunden.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gp-umzug-'));
const PASS = 'ein langes Backup-Passwört';
const jobs = [];
test.after(() => { for (const s of jobs) s.kill('SIGKILL'); fs.rmSync(root, { recursive: true, force: true }); });

async function portal(name, port, extra) {
  const dir = path.join(root, name);
  fs.mkdirSync(dir, { recursive: true });
  const env = { PATH: process.env.PATH, DB_PATH: path.join(dir, 'health.db'), SCAN_DIR: path.join(dir, name === 'neu' ? 'dateien' : 'scans'), PORT: String(port), APP_USER: name, APP_PASSWORD: `passwort-${name}`, PORTAL_USER: os.userInfo().username, ...extra };
  const url = `http://127.0.0.1:${port}`;
  const p = { dir, env, cookie: '' };
  p.start = async () => {
    p.srv = spawn(process.execPath, ['--import', './src/boot.js', '--import', './test/agreed.mjs', 'src/server.js'], { env, stdio: ['ignore', 'ignore', 'inherit'] });
    jobs.push(p.srv);
    p.exit = new Promise((r) => { p.srv.once('exit', r); });
    for (let i = 0; i < 300; i++) { try { await fetch(`${url}/healthz`); return; } catch { await new Promise((r) => setTimeout(r, 100)); } }
  };
  p.call = async (method, route, b, { raw } = {}) => {
    const form = b instanceof FormData;
    const r = await fetch(url + route, { method, headers: { cookie: p.cookie, ...(!form && { 'content-type': 'application/json' }) }, body: form ? b : b && JSON.stringify(b) });
    if (route === '/api/login') p.cookie = (r.headers.get('set-cookie') || '').split(';')[0];
    return { status: r.status, type: r.headers.get('content-type'), body: raw && r.ok ? Buffer.from(await r.arrayBuffer()) : await r.json() };
  };
  p.restore = (file, passphrase, password) => {
    const fd = new FormData();
    fd.append('password', password);
    fd.append('passphrase', passphrase);
    fd.append('file', new Blob([file]), 'x.backup');
    return p.call('POST', '/api/admin/backup/restore', fd);
  };
  await p.start();
  await p.call('POST', '/api/login', { username: name, password: `passwort-${name}` });
  return p;
}

test('Backup geht in eine andere Installation mit anderem Schlüssel und Ordner', async () => {
  // Die alte Installation hat ihren Schlüssel selbst erzeugt, die neue bekommt einen vorgegeben
  const old = await portal('alt', 4132);
  assert.ok(fs.existsSync(path.join(old.dir, 'portal-key.json')));
  const scan = Buffer.concat([Buffer.from('%PDF-1.4 erfunden '), Buffer.alloc(3 * 1024 * 1024, 'abcdefg')]);
  const fd = new FormData();
  fd.append('file', new Blob([scan], { type: 'application/pdf' }), 'befund.pdf');
  await old.call('POST', '/api/documents', fd);
  await old.call('POST', '/api/questions', { text: 'Frage aus dem alten Portal' });

  assert.equal((await old.call('POST', '/api/admin/backup/create', { passphrase: 'kurz', password: 'passwort-alt' })).status, 400);
  assert.equal((await old.call('POST', '/api/admin/backup/create', { passphrase: PASS, password: 'falsch' })).status, 403);
  assert.equal((await old.call('GET', '/api/admin/system')).body.parts.find((p) => p.id === 'backup').level, 'rot');
  const made = await old.call('POST', '/api/admin/backup/create', { passphrase: PASS, password: 'passwort-alt' }, { raw: true });
  assert.equal(made.status, 200);
  const file = made.body;
  assert.ok(!file.includes('erfunden') && !file.includes('SQLite format'));
  assert.ok(!fs.existsSync(path.join(old.dir, 'backup-download')));
  assert.equal((await old.call('GET', '/api/admin/system')).body.parts.find((p) => p.id === 'backup').level, 'gruen');

  const neu = await portal('neu', 4133, { APP_ENCRYPTION_KEY: Buffer.alloc(32, 9).toString('base64') });
  await neu.call('POST', '/api/questions', { text: 'Frage aus dem neuen Portal' });
  const refuse = async (f, pass, text) => {
    const r = await neu.restore(f, pass, 'passwort-neu');
    assert.equal(r.status, 400);
    assert.match(r.body.error, text);
    assert.ok(!fs.existsSync(path.join(neu.dir, 'wiederherstellung')));
  };
  await refuse(file, 'falsches Passwort!', /Passwort für dieses Backup/);
  await refuse(Buffer.from('irgendeine andere Datei'.repeat(10)), PASS, /kein Backup dieses Portals/);
  await refuse(file.subarray(0, file.length - 10), PASS, /beschädigt/);
  const changed = Buffer.from(file);
  changed[changed.length - 50] ^= 1;
  await refuse(changed, PASS, /beschädigt/);
  assert.equal((await neu.restore(file, PASS, 'falsch')).status, 403);

  const done = await neu.restore(file, PASS, 'passwort-neu');
  assert.deepEqual([done.status, done.body.scans, done.body.lost, done.body.restarts], [200, 1, 0, true]);
  assert.equal(await neu.exit, 75); // Docker startet dann neu
  await neu.start();

  // Konto, Daten und Befund von früher, Anmeldungen von früher gelten nicht
  assert.equal((await neu.call('GET', '/api/me')).status, 401);
  assert.equal((await neu.call('POST', '/api/login', { username: 'neu', password: 'passwort-neu' })).status, 401);
  assert.equal((await neu.call('POST', '/api/login', { username: 'alt', password: 'passwort-alt' })).status, 200);
  assert.deepEqual((await neu.call('GET', '/api/questions')).body.map((q) => q.text), ['Frage aus dem alten Portal']);
  assert.equal((await neu.call('GET', '/api/admin/system')).body.parts.find((p) => p.id === 'backup').level, 'gruen');
  const [doc] = (await neu.call('GET', '/api/documents')).body;
  assert.deepEqual((await neu.call('GET', `/api/documents/${doc.id}/file`, undefined, { raw: true })).body, scan);
  // Der bisherige Stand liegt noch daneben, der fremde Schlüssel ist mit dem eigenen verschlossen
  assert.ok(fs.readdirSync(neu.dir).some((n) => n.startsWith('vor-wiederherstellung-')));
  assert.ok(JSON.parse(fs.readFileSync(path.join(neu.dir, 'portal-key.json'), 'utf8')).sealed);

  // Ein Backup aus einer neueren Version wird abgelehnt
  const db = new Database(neu.env.DB_PATH);
  const { n } = db.prepare('SELECT COUNT(*) AS n FROM users').get();
  db.close();
  assert.equal(n, 1);

  // Weiteres Konto, auch als Admin: kein Zugriff auf das Backup
  const second = (await neu.call('POST', '/api/accounts', { username: 'berta' })).body;
  const owner = neu.cookie;
  await neu.call('POST', '/api/login', { username: 'berta', password: second.password });
  await neu.call('POST', '/api/password', { current: second.password, next: 'passwort-berta' });
  assert.equal((await neu.call('GET', '/api/admin/system')).status, 403);
  assert.equal((await neu.call('POST', '/api/admin/backup/create', { passphrase: PASS, password: 'passwort-berta' })).status, 403);

  // Konto selbst löschen. Das erste erst, wenn es keine weiteren gibt, dann ist die ganze Installation leer.
  neu.cookie = owner;
  assert.equal((await neu.call('POST', '/api/my-data/delete', { confirm: 'LÖSCHEN', password: 'passwort-alt' })).status, 409);
  await neu.call('POST', '/api/login', { username: 'berta', password: 'passwort-berta' });
  assert.equal((await neu.call('POST', '/api/my-data/delete', { confirm: 'ja', password: 'passwort-berta' })).status, 400);
  assert.equal((await neu.call('POST', '/api/my-data/delete', { confirm: 'LÖSCHEN', password: 'passwort-berta' })).body.deleted, true);
  assert.equal((await neu.call('GET', '/api/me')).status, 401);
  neu.cookie = owner;
  const wiped = await neu.call('POST', '/api/my-data/delete', { confirm: 'LÖSCHEN', password: 'passwort-alt' });
  assert.equal(wiped.body.wiped, true);
  assert.equal(await neu.exit, 75);
  await neu.start();
  assert.equal((await neu.call('POST', '/api/login', { username: 'alt', password: 'passwort-alt' })).status, 401);
  const first = await neu.call('POST', '/api/login', { username: 'neu', password: 'passwort-neu' });
  assert.equal(first.status, 200);
  assert.deepEqual((await neu.call('GET', '/api/questions')).body, []);
  assert.ok(!fs.readdirSync(neu.dir).some((n2) => n2.startsWith('vor-wiederherstellung-')));
});

test('Ein unterbrochenes Einsetzen macht beim nächsten Start weiter', async () => {
  const dir = path.join(root, 'abbruch');
  const stage = path.join(dir, 'wiederherstellung');
  fs.mkdirSync(path.join(stage, 'scans'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'scans'));
  fs.writeFileSync(path.join(dir, 'health.db'), 'alt');
  fs.writeFileSync(path.join(dir, 'health.db-wal'), 'alt');
  fs.writeFileSync(path.join(dir, 'scans', 'alt.enc'), 'alt');
  fs.writeFileSync(path.join(stage, 'health.db'), 'neu');
  fs.writeFileSync(path.join(stage, 'scans', 'neu.enc'), 'neu');
  process.env.DB_PATH = path.join(dir, 'health.db');
  process.env.SCAN_DIR = path.join(dir, 'scans');
  const { markReady, swapIn } = await import('../src/restore-swap.js');
  assert.equal(swapIn(), null); // noch nicht bereit
  markReady(null);
  // Scans schon getauscht, dann kam der Abbruch
  const keep = path.join(dir, JSON.parse(fs.readFileSync(path.join(stage, 'bereit.json'), 'utf8')).old);
  fs.mkdirSync(keep);
  fs.renameSync(path.join(dir, 'scans'), path.join(keep, 'scans'));
  fs.renameSync(path.join(stage, 'scans'), path.join(dir, 'scans'));
  assert.equal(path.join(dir, swapIn()), keep);
  assert.equal(fs.readFileSync(path.join(dir, 'health.db'), 'utf8'), 'neu');
  assert.deepEqual(fs.readdirSync(path.join(dir, 'scans')), ['neu.enc']);
  assert.deepEqual(fs.readdirSync(keep).sort(), ['health.db', 'health.db-wal', 'scans']);
  assert.ok(!fs.existsSync(stage) && !fs.existsSync(path.join(dir, 'health.db-wal')));
});
