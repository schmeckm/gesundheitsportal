import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import OpenDb from './open-db.js';
import bcrypt from 'bcryptjs';

// Personen und Werte sind erfunden
const KEY = Buffer.alloc(32, 1);
process.env.APP_ENCRYPTION_KEY = KEY.toString('base64');
const enc = (text) => {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', KEY, iv);
  const body = Buffer.concat([c.update(text), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]);
};
const TODAY = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Zurich' });
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');

// In jede Tabelle mindestens eine Zeile. mark steht in allen Texten, damit fremde Daten in einer Antwort auffallen.
function seed(db, dir, mark, person) {
  const has = person != null;
  const add = (table, row) => {
    const r = has ? { ...row, person_id: person } : row;
    return Number(db.prepare(`INSERT INTO ${table} (${Object.keys(r).join(', ')}) VALUES (${Object.keys(r).map((k) => `@${k}`).join(', ')})`).run(r).lastInsertRowid);
  };
  const file = (name) => { const f = path.join(dir, 'scans', `${mark}-${name}.enc`); fs.writeFileSync(f, enc(`%PDF-1.4 ${mark}`)); return f; };
  const draft = JSON.stringify({
    doc_date: '2020-02-01', provider: mark, doc_type: 'Laborbefund', lab: mark, notes: mark, findings: [], suggestions: [], warning: null,
    values: [{ parameter: `Entwurf ${mark}`, value: '5', unit: 'mg/l', ref_low: '', ref_high: '', measured_on: '2020-02-01', orig: 0 }],
  });
  const done = add('documents', { filename: `${mark}.pdf`, stored_path: file('done'), mime: 'application/pdf', doc_date: '2020-01-01', provider: mark, doc_type: 'Arztbericht', status: 'done', notes: mark, findings: JSON.stringify([mark]), lab: mark, thumb: enc(mark), fingerprint: `${mark}1` });
  add('documents', { filename: `${mark}.pdf`, stored_path: file('review'), mime: 'application/pdf', status: 'review', page: 1, provider: mark, extraction: draft, draft, fingerprint: `${mark}2` });
  add('documents', { filename: `${mark}.pdf`, stored_path: file('error'), mime: 'application/pdf', status: 'error', fingerprint: `${mark}3` });
  for (const [parameter, value] of [[`Laborwert ${mark}`, 9], ['TSH', 1.234], ['fT4', 15]]) add('measurements', { document_id: done, measured_on: '2020-01-01', parameter, value, unit: 'mg/l', ref_high: 5, lab: mark, source: 'lab' });
  add('measurements', { measured_on: '2020-03-01', parameter: 'fT3', value: 4, unit: 'pmol/l', lab: mark, source: 'manuell' });
  add('measurements', { measured_on: TODAY, parameter: 'Schritte', value: person === 2 ? 2222 : 1111, unit: 'Schritte', source: 'apple' });
  add('measurements', { measured_on: TODAY, parameter: `Apple ${mark}`, value: 7, unit: 'x', source: 'apple' });
  add('audit_log', { entity: 'document', parameter: mark, field: 'neu', new_value: mark, source: 'manuell' });
  add('checkins', { day: TODAY, energie: 1, stimmung: 1, schlaf: 1, notiz: mark });
  add('profile', { key: 'height_cm', value: person === 2 ? '222' : '111' });
  add('profile', { key: 'birth_date', value: person === 2 ? '1980-02-02' : '1911-11-11' });
  add('profile', { key: 'apple_auto_last', value: `2020-01-01T00:00:00.000Z${mark}` });
  add('favorites', { parameter: 'TSH' });
  add('favorites', { parameter: `Laborwert ${mark}` });
  add('intakes', { medication: `Mittel ${mark}`, dose: mark, taken_at: `${TODAY}T08:00`, note: mark });
  add('entries', { kind: 'symptom', name: `Symptom ${mark}`, at: `${TODAY}T08:00`, value: 5, note: mark });
  add('entries', { kind: 'vital', name: 'Gewicht', at: `${TODAY}T08:00`, value: 70, unit: 'kg', context: mark });
  add('gmail_account', { ...(!has && { username: 'test' }), data: enc(JSON.stringify({ client_id: 'x.apps.googleusercontent.com', client_secret: 'geheim', refresh_token: 'dauerhaft', email: `${mark}@example.com` })) });
  add('gmail_imports', { message_id: 'm1', part_id: '1', document_id: done });
  add('diagnoses', { name: `Diagnose ${mark}`, status: 'bestaetigt', document_id: done, source_label: mark, quote: mark, note: mark, begin_on: '2019' });
  add('diagnoses', { name: `Eingriff ${mark}`, status: '', kind: 'eingriff', begin_on: '2018-02' });
  add('recommendations', { created_at: '2020-01-01T00:00:00.000Z', fingerprint: 'x', items: JSON.stringify({ items: [{ kategorie: 'lebensstil', titel: mark, text: mark, basis: [] }], omitted: 0 }) });
  add('medications', { name: `Medikament ${mark}`, dose: mark, status: 'aktuell', document_id: done, source_label: mark });
  add('checkups', { name: `Kontrolle ${mark}`, due_on: TODAY, due_time: '23:59', note: mark });
  add('questions', { text: `Frage ${mark}` });
  if (has) add('passkeys', { credential_id: mark, public_key: Buffer.from(mark), counter: 0, transports: '[]', rp_id: 'localhost', name: mark, created_at: 1 });
  if (has) add('vaccinations', { name: `Impfung ${mark}`, diseases: '["fsme"]', given_on: '2019-01-01', lot: mark, place: mark, quote: mark, source_label: mark });
  if (has) add('prevention', { item: 'blutdruck', done_on: person === 2 ? '2018-02-02' : '1911-11-11' });
  if (has) add('photos', { image: enc(mark) });
  if (has) {
    const device = add('import_devices', { name: `Gerät ${mark}`, token_hash: mark, created_at: 1 });
    add('import_runs', { device_id: device, at: 1, ok: 0, skipped: mark, error: mark });
    add('workouts', { external_id: mark, name: `Training ${mark}`, started_at: '2020-01-01T08:00', device: mark });
  }
  if (has) add('goals', { metric: 'schritte', target: person === 2 ? 2222 : 1111, start_day: TODAY });
  if (has) add('emergency_card', { data: JSON.stringify({ full_name: mark, allergies: [{ name: mark, reaction: '' }] }), picks: '{}' });
  if (has) add('feature_switches', { feature: 'einfach', on_off: person === 2 ? 1 : 0 });
  if (has) add('practices', { name: mark, email: `${mark}@praxis.example` });
  if (has) add('shares', { label: mark, token_hash: mark, sections: '["labor"]', created_at: 1, expires_at: Date.now() + 1e6 });
  if (has) {
    const med = add('care_meds', { name: `Pflege ${mark}`, dose: mark, times: 'morgen', status: 'aktiv' });
    add('care_doses', { med_id: med, slot: 'morgen', status: 'genommen', at: `${TODAY}T08:00`, by_username: mark });
    add('care_visits', { arrived_at: `${TODAY}T09:00`, observation: mark, note: mark, by_username: mark });
    add('periods', { start_day: TODAY, note: mark });
    add('nutrition_bands', { parameter: 'Eiweiss (Ernährung)', low: 80, high: 140, share: 30 });
    add('lose_tips', { created_at: '2020-01-01T00:00:00.000Z', fingerprint: 'x', items: JSON.stringify({ items: [{ kategorie: 'ernaehrung', titel: mark, text: mark, basis: [] }], omitted: 0 }) });
  }
}

const start = async (t, dir, env, port, args = []) => {
  const srv = spawn(process.execPath, [...args, '--import', './test/agreed.mjs', 'src/server.js'], {
    env: { PATH: process.env.PATH, DB_PATH: path.join(dir, 't.db'), SCAN_DIR: path.join(dir, 'scans'), PORT: String(port), APP_ENCRYPTION_KEY: KEY.toString('base64'), ...env }, stdio: ['ignore', 'ignore', 'pipe'],
  });
  let stderr = '';
  srv.stderr.on('data', (d) => { stderr += d; });
  const closed = new Promise((r) => { srv.on('close', r); });
  t.after(() => srv.kill());
  for (let i = 0; i < 300; i++) {
    try { await fetch(`http://127.0.0.1:${port}/healthz`); break; } catch { await new Promise((r) => setTimeout(r, 100)); }
  }
  return { stop: () => { srv.kill(); return closed; }, stderr: () => stderr };
};
const folder = (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gp-pers-'));
  fs.mkdirSync(path.join(dir, 'scans'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
};
const tablesOf = (db) => db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all().map((r) => r.name);
const columnsOf = (db, table) => db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);

test('Bestehende Datenbank: nichts geht verloren, alles gehört der ersten Person, Login und Sitzung gelten weiter', async (t) => {
  const PORT = 4061;
  const dir = folder(t);
  let db = new Database(path.join(dir, 't.db'));
  db.exec(fs.readFileSync('test/schema-vor-personen.sql', 'utf8'));
  db.prepare('INSERT INTO users VALUES (?, ?)').run('test', bcrypt.hashSync('erstes-passwort', 4));
  db.prepare('INSERT INTO sessions VALUES (?, ?, ?)').run(sha('alte-sitzung'), 'test', Date.now() + 1e6);
  seed(db, dir, 'ALT');
  // recommendations.id (immer 1) und der Benutzername am Gmail-Zugang sind durch die Kennung ersetzt
  const dropped = { recommendations: ['id'], gmail_account: ['username'] };
  const old = Object.fromEntries(tablesOf(db).map((name) => {
    const cols = columnsOf(db, name).filter((c) => !dropped[name]?.includes(c)).join(', ');
    return [name, { cols, rows: db.prepare(`SELECT ${cols} FROM ${name}`).all().map((r) => JSON.stringify(r)).sort() }];
  }));
  db.close();

  const check = () => {
    db = new OpenDb(path.join(dir, 't.db'), { readonly: true });
    for (const [name, { cols, rows }] of Object.entries(old)) {
      assert.ok(rows.length, `${name} braucht Testdaten`);
      assert.deepEqual(db.prepare(`SELECT ${cols} FROM ${name}`).all().map((r) => JSON.stringify(r)).sort(), rows, name);
      if (name !== 'sessions') assert.deepEqual(db.prepare(`SELECT DISTINCT person_id AS p FROM ${name}`).all(), [{ p: 1 }], name);
    }
    assert.deepEqual(db.pragma('foreign_key_check'), []);
    assert.equal(db.pragma('integrity_check', { simple: true }), 'ok');
    db.close();
  };
  let srv = await start(t, dir, {}, PORT);
  check();
  const url = `http://127.0.0.1:${PORT}`;
  assert.deepEqual(await (await fetch(`${url}/api/me`, { headers: { cookie: 'gp_session=alte-sitzung' } })).json(), { username: 'test', account: 1, person: 1, owner: true, admin: true, must_change: false, records: [{ id: 1, name: 'test', own: true }], requests: 0, care: false, country: null, notice: true, ask_ai: false });
  const login = await fetch(`${url}/api/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'test', password: 'erstes-passwort' }) });
  assert.equal(login.status, 200);
  await srv.stop();

  // Ein zweiter Start ändert nichts mehr
  delete old.sessions;
  srv = await start(t, dir, {}, PORT);
  check();
});

test('Bricht die Umstellung ab, bleibt die alte Datenbank unverändert', async (t) => {
  const dir = folder(t);
  const db = new Database(path.join(dir, 't.db'));
  t.after(() => db.close());
  db.exec(fs.readFileSync('test/schema-vor-personen.sql', 'utf8'));
  db.prepare('INSERT INTO users VALUES (?, ?)').run('test', 'x');
  seed(db, dir, 'ALT');
  db.exec('CREATE TABLE recommendations_neu (x)'); // steht einem der letzten Schritte im Weg
  const dump = () => JSON.stringify([db.prepare('SELECT name, sql FROM sqlite_master ORDER BY name').all().filter((r) => r.name !== 'idx_apple_unique'), tablesOf(db).map((n) => db.prepare(`SELECT * FROM ${n}`).all())]);
  const before = dump();
  const srv = spawn(process.execPath, ['--import', './test/agreed.mjs', 'src/server.js'], { env: { PATH: process.env.PATH, DB_PATH: path.join(dir, 't.db'), SCAN_DIR: path.join(dir, 'scans'), PORT: '4062', APP_ENCRYPTION_KEY: KEY.toString('base64') }, stdio: 'ignore' });
  t.after(() => srv.kill());
  assert.notEqual(await new Promise((r) => { srv.on('close', r); }), 0);
  assert.equal(dump(), before);
});

// Alle Wege aus dem Quelltext, damit auch künftige geprüft werden
function routes() {
  const out = [];
  for (const f of fs.readdirSync('src').filter((n) => n.endsWith('.js'))) {
    const src = fs.readFileSync(path.join('src', f), 'utf8');
    for (const [, target, method, p] of src.matchAll(/\b(app|\w+Router)\.(get|post|put|patch|delete)\(['`]([^'`]+)['`]/g)) {
      const full = target === 'app' ? p : `/api${p}`;
      if (!full.startsWith('/api/')) continue;
      if (full.includes('${route}')) for (const r of ['medications', 'checkups']) out.push([method.toUpperCase(), full.replace('${route}', r)]);
      else out.push([method.toUpperCase(), full]);
    }
  }
  return out;
}

test('Zwei Personen: kein Weg zeigt oder ändert Daten der anderen Person', async (t) => {
  const PORT = 4063;
  const dir = folder(t);
  const f = (n, text = '') => { fs.writeFileSync(path.join(dir, n), text); return path.join(dir, n); };
  const env = {
    APP_USER: 'anna', APP_PASSWORD: 'passwort-anna', ANTHROPIC_API_KEY: 'test',
    MOCK_REPLY: f('reply', JSON.stringify({ stop_reason: 'end_turn', content: [{ type: 'text', text: 'ok' }] })), MOCK_LOG: f('log'), GOOGLE_STATE: f('state', 'short'), GOOGLE_LOG: f('google'),
  };
  const srv = await start(t, dir, env, PORT, ['--import', './test/mock-recommend.mjs', '--import', './test/mock-google.mjs']);
  const db = new OpenDb(path.join(dir, 't.db'));
  t.after(() => db.close());

  // Jede Tabelle ist entweder persönlich oder steht hier bewusst als Ausnahme
  process.env.DB_PATH = path.join(dir, 'leer.db');
  const { PERSONAL } = await import('../src/db.js');
  assert.deepEqual(tablesOf(db).filter((n) => !PERSONAL.includes(n)).sort(), ['ai_settings', 'ai_usage', 'audit_by', 'care_grants', 'family', 'login_history', 'pair_codes', 'password_resets', 'persons', 'portal_settings', 'sessions', 'setup', 'users']);
  for (const n of PERSONAL) assert.ok(columnsOf(db, n).includes('person_id'), n);
  assert.throws(() => db.prepare("INSERT INTO questions (text) VALUES ('x')").run(), /person_id fehlt/);

  db.prepare('INSERT INTO persons (id) VALUES (2)').run();
  db.prepare('INSERT INTO users (username, pass_hash, person_id) VALUES (?, ?, 2)').run('berta', bcrypt.hashSync('passwort-berta', 4));
  seed(db, dir, 'ANNAS', 1);
  seed(db, dir, 'BERTAS', 2);
  for (const n of PERSONAL) for (const p of [1, 2]) assert.ok(db.prepare(`SELECT 1 FROM ${n} WHERE person_id = ?`).get(p), `${n} ohne Testdaten`);

  const login = async (username) => (await fetch(`http://127.0.0.1:${PORT}/api/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username, password: `passwort-${username}` }) })).headers.get('set-cookie').split(';')[0];
  const cookies = { anna: await login('anna'), berta: await login('berta') };
  const call = async (who, method, p, body) => {
    const r = await fetch(`http://127.0.0.1:${PORT}${p}`, { method, headers: { cookie: cookies[who], ...(body && { 'content-type': 'application/json' }) }, body: body && JSON.stringify(body) });
    return { status: r.status, text: Buffer.from(await r.arrayBuffer()).toString('latin1') };
  };
  const rowsOf = (person) => JSON.stringify(PERSONAL.map((n) => [n, db.prepare(`SELECT * FROM ${n} WHERE person_id = ?`).all(person).map((r) => JSON.stringify(r)).sort()]));
  const filesOf = (mark) => fs.readdirSync(path.join(dir, 'scans')).filter((n) => n.startsWith(mark)).length;
  const annas = rowsOf(1);
  const FOREIGN = /ANNAS|\b1111\b|"111"|1911-11-11/;

  // Zuerst Lesen ohne Kennung: eigene Daten kommen an
  for (const p of ['/api/documents', '/api/trends', '/api/overview', '/api/chronology', '/api/audit', '/api/questions', '/api/gmail', '/api/entries', '/api/timeline', '/api/thyroid', '/api/emergency', '/api/vaccinations', '/api/care/today']) {
    assert.match((await call('berta', 'GET', p)).text, /BERTAS|1\.234/, p);
  }

  const compared = (await call('berta', 'GET', '/api/before-after?day=2020-01-15&days=90')).text;
  assert.match(compared, /Laborwert BERTAS/);
  assert.doesNotMatch(compared, FOREIGN);

  // Dann jeder Weg mit den Kennungen von Anna, als Berta
  const all = routes();
  assert.ok(all.length > 70, `nur ${all.length} Wege gefunden`);
  const skip = ['/api/login', '/api/logout', '/api/password', '/api/me'];
  const ids = [...new Set(PERSONAL.filter((n) => columnsOf(db, n)[0] === 'id').flatMap((n) => db.prepare(`SELECT id FROM ${n} WHERE person_id = 1`).all().map((r) => r.id)))];
  // Kennungen, die in einer anderen Tabelle Berta gehören, dürfen dort wirken. Bei Anna darf sich nichts ändern.
  const body = {
    ids, done: true, status: 'abgesetzt', name: 'Neu', due_on: TODAY, due_time: '23:58', note: 'x', kind: 'eingriff', value: '3', unit: 'x', measured_on: '2021-01-01', parameter: 'Laborwert ANNAS'.replace('ANNAS', 'neu'),
    on: true, height_cm: 180, birth_date: '1980-02-03', energie: 5, message: 'Hallo', text: 'Frage neu', medication: 'Testmittel', at: `${TODAY}T09:00`, message_id: 'm1', part_id: '1', values: [], findings: [], suggestions: [], doc_type: 'Arztbericht', doc_date: '2021-01-01', notes: 'neu', provider: 'neu', lab: 'neu', tsh: '2', document_id: ids[0], item: 'blutdruck', done_on: '2021-01-01', given_on: '2021-01-01', diseases: ['grippe'], state: 'an',
  };
  for (const [method, p] of all.filter(([, x]) => !skip.includes(x))) {
    for (const id of p.includes(':id') ? ids : [0]) {
      const target = p.replace(':id', id);
      const r = await call('berta', method, target, method === 'GET' ? undefined : body);
      assert.doesNotMatch(r.text, FOREIGN, `${method} ${target}`);
      assert.doesNotMatch(r.text, /<!DOCTYPE/, `${method} ${target}: ${r.text.slice(0, 300)}`);
      assert.equal(rowsOf(1), annas, `${method} ${target} hat fremde Daten geändert`);
    }
  }
  assert.equal(filesOf('ANNAS'), 3);
  // Auch an die Anthropic-API ging nur, was Berta gehört
  assert.ok(fs.readFileSync(env.MOCK_LOG, 'utf8').length > 100);
  assert.doesNotMatch(fs.readFileSync(env.MOCK_LOG, 'utf8'), FOREIGN);
  assert.doesNotMatch(srv.stderr(), /ohne angemeldete Person/);

  // Dieselbe Datei darf bei beiden liegen, bei derselben Person nur einmal
  fs.writeFileSync(env.MOCK_REPLY, JSON.stringify({ stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify({ doc_type: 'Laborbefund', doc_date: '2020-05-05', values: [] }) }] }));
  const upload = async (who) => {
    const fd = new FormData();
    fd.append('file', new Blob(['%PDF-1.4 gleiche Datei'], { type: 'application/pdf' }), 'gleich.pdf');
    return (await fetch(`http://127.0.0.1:${PORT}/api/documents`, { method: 'POST', headers: { cookie: cookies[who] }, body: fd })).status;
  };
  assert.deepEqual([await upload('anna'), await upload('berta'), await upload('berta')], [200, 200, 409]);
  assert.deepEqual(db.prepare("SELECT person_id FROM documents WHERE filename = 'gleich.pdf' ORDER BY id").all().map((r) => r.person_id), [1, 2]);

  // Parallele Anfragen geraten nicht durcheinander
  const mixed = await Promise.all(Array.from({ length: 40 }, (_, i) => call(i % 2 ? 'berta' : 'anna', 'GET', '/api/questions')));
  mixed.forEach((r, i) => assert.doesNotMatch(r.text, i % 2 ? /ANNAS/ : /BERTAS|Frage neu/));
});
