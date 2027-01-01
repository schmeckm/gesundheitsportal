import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from './open-db.js';

// crypto.js liest den Schlüssel beim Laden, darum erst danach importieren
process.env.APP_ENCRYPTION_KEY = Buffer.alloc(32, 1).toString('base64');
const { encrypt } = await import('../src/crypto.js');
const { isDue } = await import('../src/backup.js');
const { backupReminder, backupView } = await import('../src/backup-status.js');

const HOUR = 3600000;
const hasRestic = spawnSync('restic', ['version']).status === 0;

test('Backup ist fällig, wenn das letzte zu alt ist, das Ziel wechselt oder ein Fehler vorliegt', () => {
  const now = 1e12;
  const due = (status, lastAttempt) => isDue({ target: 'a', ...status }, { target: 'a', interval: 24 * HOUR, lastAttempt, now });
  assert.equal(due({}), true);
  assert.equal(due({ lastSuccess: now - 23 * HOUR }), false);
  assert.equal(due({ lastSuccess: now - 24 * HOUR }), true);
  assert.equal(due({ lastSuccess: now - HOUR, target: 'b' }), true);
  assert.equal(due({ lastSuccess: now - HOUR, error: 'x' }, now - 2 * HOUR), true);
  assert.equal(due({ lastSuccess: now - HOUR, error: 'x' }, now - HOUR / 2), false);
});

test('Das Portal erinnert an ein fehlendes, altes oder fehlgeschlagenes Backup', () => {
  const now = 1e12;
  assert.match(backupReminder({}, now), /nicht eingerichtet/);
  assert.equal(backupReminder({ lastSuccess: now - 48 * HOUR }, now), null);
  assert.match(backupReminder({ lastSuccess: now - 72 * HOUR }, now), /vor 3 Tagen/);
  assert.match(backupReminder({ lastSuccess: now, error: 'Ziel fehlt.' }, now), /fehlgeschlagen: Ziel fehlt/);
});

test('Der angezeigte Backup-Stand nennt Zeitpunkt und Prüfung, ohne Pfade', () => {
  const last = 1e12;
  assert.deepEqual(backupView({}), { last: null, verified: null, problem: 'Das automatische Backup ist noch nicht eingerichtet oder noch nie gelaufen.' });
  assert.deepEqual(backupView({ lastSuccess: last, lastVerified: last + 1000, target: 'geheim' }), { last, verified: last + 1000, problem: backupReminder({ lastSuccess: last }) });
});

// Alle Daten sind erfunden. Braucht restic auf dem Rechner, sonst wird der Test übersprungen.
test('Sichern bei laufendem Portal und vollständig wiederherstellen', { skip: !hasRestic && 'restic ist nicht installiert' }, async (t) => {
  const PORT = 3986;
  const url = `http://127.0.0.1:${PORT}`;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gp-backup-'));
  const data = path.join(dir, 'data');
  const env = {
    PATH: process.env.PATH, HOME: dir, PORT: String(PORT), DB_PATH: path.join(data, 'health.db'), SCAN_DIR: path.join(data, 'scans'),
    APP_USER: 'test', APP_PASSWORD: 'erstes-passwort', APP_ENCRYPTION_KEY: process.env.APP_ENCRYPTION_KEY,
    RESTIC_REPOSITORY: path.join(dir, 'ziel'), RESTIC_PASSWORD: 'test-backup',
  };
  let srv;
  let db;
  const up = async () => {
    srv = spawn(process.execPath, ['--import', './test/agreed.mjs', 'src/server.js'], { env, stdio: 'ignore' });
    for (let i = 0; i < 300; i++) { try { await fetch(`${url}/healthz`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
  };
  const down = async () => { const end = new Promise((r) => srv.once('exit', r)); srv.kill(); await end; };
  t.after(() => { db?.close(); srv?.kill(); fs.rmSync(dir, { recursive: true, force: true }); });
  const cli = (args, extra) => {
    const r = spawnSync(process.execPath, ['src/backup.js', ...args], { env: { ...env, ...extra }, encoding: 'utf8' });
    return { ok: r.status === 0, out: r.stdout + r.stderr };
  };
  const status = () => JSON.parse(fs.readFileSync(path.join(data, 'backup-status.json'), 'utf8'));

  await up();
  db = new Database(env.DB_PATH);
  // Ohne Checkpoint liegen die Zeilen nur in der WAL-Datei. Genau die muss das Backup mitnehmen.
  db.pragma('wal_autocheckpoint = 0');
  const add = (id, text) => {
    const file = path.join(env.SCAN_DIR, `${id}.enc`);
    fs.writeFileSync(file, encrypt(Buffer.from(text)));
    db.prepare("INSERT INTO documents (id, filename, mime, stored_path, status, person_id) VALUES (?, 'test.pdf', 'application/pdf', ?, 'done', 1)").run(id, file);
    db.prepare("INSERT INTO measurements (document_id, measured_on, parameter, value, person_id) VALUES (?, '2020-01-01', 'Testwert', ?, 1)").run(id, id);
  };
  add(1, 'Scan eins');
  add(2, 'Scan zwei');

  assert.match(cli(['jetzt'], { RESTIC_PASSWORD: '' }).out, /RESTIC_PASSWORD fehlt/);
  const first = cli(['jetzt']);
  assert.ok(first.ok, first.out);
  assert.match(first.out, /2 Scans lesbar/);
  assert.equal(status().error, null);
  assert.ok(status().lastVerified);
  assert.ok(!fs.existsSync(path.join(data, 'backup-tmp')));

  // Fehler werden erkannt und benannt
  assert.match(cli(['jetzt'], { RESTIC_PASSWORD: 'falsch' }).out, /RESTIC_PASSWORD passt nicht/);
  assert.match(status().error, /passt nicht/);
  const otherKey = { APP_ENCRYPTION_KEY: Buffer.alloc(32, 2).toString('base64') };
  const wrong = cli(['pruefen'], otherKey);
  assert.equal(wrong.ok, false);
  assert.match(wrong.out, /Datenbank im Backup.*Schlüssel passt nicht/);
  assert.match(cli(['wiederherstellen']).out, /Portal läuft noch/);

  // Nach dem Backup geht etwas verloren und etwas kommt dazu
  db.prepare('DELETE FROM measurements').run();
  fs.rmSync(path.join(env.SCAN_DIR, '1.enc'));
  add(3, 'Scan drei');
  db.close();
  await down();

  assert.equal(cli(['wiederherstellen'], otherKey).ok, false);
  assert.ok(fs.existsSync(path.join(env.SCAN_DIR, '3.enc')), 'nach einem Abbruch ist der bisherige Stand unverändert');

  const restored = cli(['wiederherstellen']);
  assert.ok(restored.ok, restored.out);
  db = new Database(env.DB_PATH);
  assert.deepEqual(db.prepare('SELECT document_id, value FROM measurements ORDER BY id').raw().all(), [[1, 1], [2, 2]]);
  assert.deepEqual(fs.readdirSync(env.SCAN_DIR).sort(), ['1.enc', '2.enc']);
  const kept = fs.readdirSync(data).find((f) => f.startsWith('vor-wiederherstellung-'));
  assert.ok(fs.existsSync(path.join(data, kept, 'scans', '3.enc')));

  // Das Portal startet mit den zurückgeholten Daten, die Anmeldung funktioniert
  await up();
  const login = await fetch(`${url}/api/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'test', password: 'erstes-passwort' }) });
  assert.equal(login.status, 200);

  // Der Dienst sichert von selbst. Fehlt das bisherige Backup am Ziel, fängt er nicht unbemerkt neu an.
  const service = async (until) => {
    const p = spawn(process.execPath, ['src/backup.js'], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    p.stdout.on('data', (d) => { out += d; });
    for (let i = 0; i < 200 && !until.test(out); i++) await new Promise((r) => setTimeout(r, 100));
    p.kill();
    assert.match(out, until);
  };
  const s = status();
  fs.writeFileSync(path.join(data, 'backup-status.json'), JSON.stringify({ ...s, lastSuccess: Date.now() - 25 * HOUR }));
  await service(/Backup erstellt/);
  fs.renameSync(env.RESTIC_REPOSITORY, `${env.RESTIC_REPOSITORY}-weg`);
  fs.writeFileSync(path.join(data, 'backup-status.json'), JSON.stringify({ ...s, lastSuccess: Date.now() - 25 * HOUR }));
  await service(/Ist das Laufwerk verbunden/);
  assert.ok(!fs.existsSync(env.RESTIC_REPOSITORY));
});
