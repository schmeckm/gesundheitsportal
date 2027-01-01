import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from './open-db.js';
import bcrypt from 'bcryptjs';

// Personen und Werte sind erfunden. anna = 1 (erste Person), berta = 2, carla = 3
async function portal(t, port) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gp-familie-'));
  const f = (n, text = '') => { fs.writeFileSync(path.join(dir, n), text); return path.join(dir, n); };
  const env = {
    PATH: process.env.PATH, DB_PATH: path.join(dir, 't.db'), SCAN_DIR: path.join(dir, 'scans'), PORT: String(port), APP_USER: 'anna', APP_PASSWORD: 'passwort-anna',
    APP_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64'), ANTHROPIC_API_KEY: 'test', MOCK_LOG: f('log'),
    MOCK_REPLY: f('reply', JSON.stringify({ model: 'claude-sonnet-5-6', stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify({ doc_type: 'Laborbefund', doc_date: '2020-05-05', values: [] }) }], usage: { input_tokens: 10_000, output_tokens: 2_000 } })),
  };
  const srv = spawn(process.execPath, ['--import', './test/mock-recommend.mjs', '--import', './test/agreed.mjs', 'src/server.js'], { env, stdio: 'ignore' });
  const url = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 300; i++) { try { await fetch(`${url}/healthz`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
  const db = new Database(env.DB_PATH);
  t.after(() => { db.close(); srv.kill(); fs.rmSync(dir, { recursive: true, force: true }); });
  for (const [i, name] of ['berta', 'carla'].entries()) {
    db.prepare('INSERT INTO persons (id) VALUES (?)').run(i + 2);
    db.prepare('INSERT INTO users (username, pass_hash, person_id) VALUES (?, ?, ?)').run(name, bcrypt.hashSync(`passwort-${name}`, 4), i + 2);
  }
  const cookies = {};
  const call = async (who, method, p, body, headers = {}) => {
    const form = body instanceof FormData;
    const r = await fetch(url + p, { method, headers: { cookie: cookies[who] || '', ...(body && !form && { 'content-type': 'application/json' }), ...headers }, body: form ? body : body && JSON.stringify(body) });
    if (p === '/api/login' && r.ok) cookies[who] = r.headers.get('set-cookie').split(';')[0];
    const text = await r.text();
    return { status: r.status, body: text.startsWith('{') || text.startsWith('[') ? JSON.parse(text) : text };
  };
  const login = (who, password = `passwort-${who}`) => call(who, 'POST', '/api/login', { username: who, password });
  for (const who of ['anna', 'berta', 'carla']) await login(who);
  return { db, env, call, login };
}
const pdf = (text) => { const fd = new FormData(); fd.append('file', new Blob([`%PDF-1.4 ${text}`], { type: 'application/pdf' }), 't.pdf'); return fd; };

test('Akte mit eigenem Konto: erst nach Zustimmung, jederzeit beendet', async (t) => {
  const { db, call } = await portal(t, 4101);
  const pw = { password: 'passwort-berta' };
  await call('berta', 'POST', '/api/questions', { text: 'BERTAS Frage' });
  await call('anna', 'POST', '/api/questions', { text: 'ANNAS Frage' });
  db.prepare("INSERT INTO gmail_account (data, person_id) VALUES (x'00', 2)").run();

  // Ohne Zustimmung geht nichts, auch nicht als Admin und nicht nach der Anfrage
  const open = (who, person) => call(who, 'POST', '/api/family/open', { person });
  assert.equal((await open('anna', 2)).status, 403);
  assert.equal((await call('anna', 'POST', '/api/family/request', { username: 'niemand' })).status, 404);
  assert.equal((await call('anna', 'POST', '/api/family/request', { username: 'anna' })).status, 400);
  assert.deepEqual((await call('anna', 'POST', '/api/family/request', { username: 'berta' })).body.carried, [{ id: 2, name: 'berta', login: true, pending: true, others: [] }]);
  assert.equal((await call('anna', 'POST', '/api/family/request', { username: 'berta' })).status, 409);
  assert.equal((await open('anna', 2)).status, 403);
  assert.equal((await call('anna', 'GET', '/api/me')).body.records.length, 1);
  for (const body of [{ person: '2' }, { person: null }, {}]) assert.equal((await call('anna', 'POST', '/api/family/open', body)).status, 403);
  // Auch ein von Hand gesetzter Wert in der Sitzung hilft nicht
  db.prepare("UPDATE sessions SET open_person = 2 WHERE username = 'anna'").run();
  assert.match(JSON.stringify((await call('anna', 'GET', '/api/questions')).body), /ANNAS/);
  db.prepare('UPDATE sessions SET open_person = NULL').run();

  // Berta sieht die Anfrage und stimmt mit ihrem Passwort zu
  assert.equal((await call('berta', 'GET', '/api/me')).body.requests, 1);
  assert.equal((await call('berta', 'POST', '/api/family/allow', { username: 'anna', password: 'falsch' })).status, 403);
  assert.equal((await open('anna', 2)).status, 403);
  assert.deepEqual((await call('berta', 'POST', '/api/family/allow', { username: 'anna', ...pw })).body.carers, [{ id: 1, name: 'anna', pending: false }]);

  assert.equal((await open('anna', 2)).status, 200);
  const me = (await call('anna', 'GET', '/api/me')).body;
  assert.deepEqual([me.account, me.person, me.records.map((r) => r.name)], [1, 2, ['anna', 'berta']]);
  const b = { 'x-person': '2' };
  assert.match(JSON.stringify((await call('anna', 'GET', '/api/questions', undefined, b)).body), /BERTAS/);
  await call('anna', 'POST', '/api/values', { parameter: 'Testwert', value: '9', ref_high: '5', measured_on: '2020-01-01' }, b);
  assert.deepEqual(db.prepare("SELECT person_id FROM measurements WHERE parameter = 'Testwert'").all(), [{ person_id: 2 }]);
  // Berta sieht, wer es war. Bei eigenen Änderungen steht kein Name.
  assert.equal((await call('berta', 'GET', '/api/audit')).body.find((r) => r.parameter === 'Testwert').by, 'anna');
  await call('berta', 'POST', '/api/values', { parameter: 'Eigener', value: '1', measured_on: '2020-01-01' });
  assert.equal((await call('berta', 'GET', '/api/audit')).body.find((r) => r.parameter === 'Eigener').by, null);

  // Was zum Konto gehört, bleibt Annas: Passwort, Passkeys, Postfach, Familie, Verwaltung
  assert.equal((await call('anna', 'GET', '/api/gmail', undefined, b)).body.configured, false);
  await call('anna', 'PUT', '/api/gmail/client', { client_id: 'x.apps.googleusercontent.com', client_secret: 'y' }, b);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM gmail_account WHERE person_id = 1').get().n, 1);
  assert.equal(db.prepare('SELECT hex(data) AS d FROM gmail_account WHERE person_id = 2').get().d, '00');
  assert.equal((await call('anna', 'POST', '/api/password', { current: 'passwort-berta', next: 'neues-passwort' }, b)).status, 403);
  assert.equal((await call('anna', 'POST', '/api/family/allow', { username: 'carla', password: 'passwort-anna' }, b)).status, 200);
  assert.deepEqual(db.prepare('SELECT person_id FROM family WHERE carer_id = 3').all(), [{ person_id: 1 }]);
  assert.equal((await call('anna', 'GET', '/api/admin', undefined, b)).status, 200);
  assert.doesNotMatch(JSON.stringify((await call('anna', 'GET', '/api/reminders', undefined, b)).body), /Backup/);
  // Ein Link gälte über das Ende der Erlaubnis hinaus
  assert.equal((await call('anna', 'POST', '/api/shares', { label: 'x', days: 7, sections: ['labor'] }, b)).status, 403);
  // Carla führt Anna mit, nicht Berta
  assert.equal((await open('carla', 1)).status, 200);
  assert.equal((await open('carla', 2)).status, 403);
  // Umgekehrt sieht Berta Annas Akte nicht
  assert.equal((await open('berta', 1)).status, 403);

  // Ein Tab mit der vorherigen Akte schreibt nicht in die falsche
  const stale = await call('anna', 'POST', '/api/questions', { text: 'verirrt' }, { 'x-person': '1' });
  assert.deepEqual([stale.status, stale.body.record_changed], [409, true]);
  assert.equal((await call('anna', 'POST', '/api/questions', { text: 'verirrt' }, { 'x-person': '3' })).status, 401);

  // Beendet: sofort, auch in der offenen Sitzung
  assert.equal((await call('berta', 'POST', '/api/family/carers/1/end', {})).body.carers.length, 0);
  assert.equal((await call('anna', 'POST', '/api/questions', { text: 'verirrt' }, b)).status, 409);
  assert.doesNotMatch(JSON.stringify((await call('anna', 'GET', '/api/questions')).body), /BERTAS/);
  assert.equal((await open('anna', 2)).status, 403);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM questions WHERE text = 'verirrt'").get().n, 0);
});

test('Akte ohne Konto: anlegen, gemeinsam führen, löschen', async (t) => {
  const { db, env, call } = await portal(t, 4102);
  const anna = { password: 'passwort-anna' };
  for (const name of ['', ' ', 'x'.repeat(41)]) assert.equal((await call('anna', 'POST', '/api/family/records', { name })).status, 400);
  const kid = (await call('anna', 'POST', '/api/family/records', { name: 'Mia' })).body.carried[0];
  assert.equal((await call('anna', 'POST', '/api/family/records', { name: 'mia' })).status, 409);
  const p = `/api/family/records/${kid.id}`;
  await call('anna', 'POST', '/api/family/open', { person: kid.id });
  assert.equal((await call('anna', 'POST', '/api/documents', pdf('Mia'))).status, 200);
  assert.equal(db.prepare('SELECT person_id FROM documents').get().person_id, kid.id);
  // Die KI-Kosten zählen zu dem Konto, das den Aufruf ausgelöst hat
  assert.deepEqual(db.prepare('SELECT account_id FROM ai_usage').all(), [{ account_id: 1 }]);
  // Hier darf die führende Person einen Link erstellen, denn das Kind hat kein Konto
  const { token } = (await call('anna', 'POST', '/api/shares', { label: 'Praxis', days: 7, sections: ['labor'] })).body;
  assert.equal((await call('', 'GET', '/api/share', undefined, { authorization: `Bearer ${token}` })).body.freigabe.von, 'Mia');

  // Fremde kommen an keinen Weg
  for (const [end, body] of [['rename', { name: 'x' }], ['share', { username: 'carla', password: 'passwort-berta' }], ['unshare', { carer: 1, password: 'passwort-berta' }], ['delete', { password: 'passwort-berta' }], ['leave', {}]]) {
    assert.equal((await call('berta', 'POST', `${p}/${end}`, body)).status, 404, end);
  }
  assert.doesNotMatch(JSON.stringify([(await call('berta', 'GET', '/api/family')).body, (await call('anna', 'GET', '/api/admin')).body]), /Mia/);

  // Allein führen heisst: nicht einfach aufhören. Gemeinsam: nicht löschen.
  assert.equal((await call('anna', 'POST', `${p}/leave`, {})).status, 409);
  assert.equal((await call('anna', 'POST', `${p}/share`, { username: 'berta', password: 'falsch' })).status, 403);
  assert.equal((await call('anna', 'POST', `${p}/share`, { username: 'berta', ...anna })).body.carried[0].others[0].name, 'berta');
  assert.equal((await call('berta', 'POST', '/api/family/open', { person: kid.id })).status, 200);
  assert.equal((await call('berta', 'GET', '/api/documents')).body.length, 1);
  assert.equal((await call('anna', 'POST', `${p}/delete`, anna)).status, 409);
  assert.equal((await call('berta', 'POST', `${p}/rename`, { name: 'Mia M.' })).status, 200);
  assert.equal((await call('anna', 'POST', `${p}/unshare`, { carer: 2, ...anna })).status, 200);
  assert.equal((await call('berta', 'POST', '/api/family/open', { person: kid.id })).status, 403);
  assert.deepEqual((await call('berta', 'GET', '/api/documents')).body, []);

  // Löschen entfernt Werte und Scans, und die offene Akte ist wieder die eigene
  assert.equal(fs.readdirSync(env.SCAN_DIR).length, 1);
  assert.equal((await call('anna', 'POST', `${p}/delete`, { password: 'falsch' })).status, 403);
  assert.equal((await call('anna', 'POST', `${p}/delete`, anna)).body.left, 0);
  assert.equal(fs.readdirSync(env.SCAN_DIR).length, 0);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM documents').get().n, 0);
  assert.equal((await call('anna', 'GET', '/api/me')).body.person, 1);
  assert.equal((await call('anna', 'POST', '/api/family/open', { person: kid.id })).status, 403);
});

test('Verwaltung: zweiter Admin, letzte Anmeldung, Kosten, keine Akten', async (t) => {
  const { db, call, login } = await portal(t, 4103);
  const anna = { password: 'passwort-anna' };
  const berta = { password: 'passwort-berta' };
  assert.equal((await call('berta', 'GET', '/api/admin')).status, 403);
  assert.equal((await call('carla', 'GET', '/api/admin/backup')).status, 403);
  assert.equal((await call('anna', 'POST', '/api/accounts/2/admin', { admin: true, password: 'falsch' })).status, 403);
  assert.equal((await call('anna', 'POST', '/api/accounts/2/admin', { admin: 'ja', ...anna })).status, 400);
  assert.equal((await call('anna', 'POST', '/api/accounts/2/admin', { admin: true, ...anna })).status, 200);

  // Kosten je Konto, ältere Aufrufe ohne Zuordnung
  await call('carla', 'POST', '/api/documents', pdf('GEHEIM'));
  await call('carla', 'POST', '/api/questions', { text: 'GEHEIM' });
  const d = (await call('berta', 'GET', '/api/admin')).body;
  assert.deepEqual(d.accounts.map((a) => [a.username, a.owner, a.admin]), [['anna', true, true], ['berta', false, true], ['carla', false, false]]);
  assert.ok(d.accounts.every((a) => Date.now() - a.last_login_at < 60_000));
  assert.deepEqual(d.costs.by.map((c) => [c.id, c.calls]), [[3, 1]]);
  assert.match(d.backup.problem, /noch nie gelaufen/);
  assert.deepEqual((await call('berta', 'GET', '/api/admin/backup')).body, d.backup);
  assert.doesNotMatch(JSON.stringify(d), /GEHEIM|t\.pdf|pass_hash/);

  // Admin heisst nicht: Akten sehen. Weitere Admins bestimmt nur Anna, ihr Konto bleibt geschützt.
  for (const person of [1, 3]) assert.equal((await call('berta', 'POST', '/api/family/open', { person })).status, 403);
  assert.match(JSON.stringify((await call('berta', 'GET', '/api/reminders')).body), /Backup/);
  assert.equal((await call('berta', 'POST', '/api/accounts/3/admin', { admin: true, ...berta })).status, 403);
  assert.equal((await call('berta', 'POST', '/api/accounts/1/admin', { admin: false, ...berta })).status, 403);
  assert.equal((await call('berta', 'POST', '/api/accounts/1/delete', berta)).status, 403);
  assert.equal((await call('berta', 'POST', '/api/accounts/2/delete', berta)).status, 404);

  // Vergessenes Passwort der ersten Person: die Vertretung hilft, und Anna sieht es danach
  const reset = (await call('berta', 'POST', '/api/accounts/1/reset', berta)).body;
  assert.equal((await call('anna', 'GET', '/api/me')).status, 401);
  await login('anna', reset.password);
  await call('anna', 'POST', '/api/password', { current: reset.password, next: 'passwort-anna' });
  assert.equal((await call('anna', 'GET', '/api/audit')).body.find((r) => r.field === 'Passwort zurückgesetzt').by, 'berta');

  // Ein Konto, das allein eine Akte führt, lässt sich nicht löschen
  await call('carla', 'POST', '/api/family/records', { name: 'Leo' });
  const r = await call('anna', 'POST', '/api/accounts/3/delete', anna);
  assert.equal(r.status, 409);
  assert.doesNotMatch(r.body.error, /Leo/);
  db.prepare('INSERT INTO family (person_id, carer_id, granted_at) SELECT person_id, 1, 1 FROM family').run();
  assert.equal((await call('berta', 'POST', '/api/accounts/3/delete', berta)).status, 200);
  assert.deepEqual((await call('anna', 'GET', '/api/admin')).body.costs.by.map((c) => [c.id, c.calls]), [[null, 1]]);

  // Entzogen gilt sofort
  await call('anna', 'POST', '/api/accounts/2/admin', { admin: false, ...anna });
  assert.equal((await call('berta', 'GET', '/api/admin')).status, 403);
  assert.equal((await call('berta', 'GET', '/api/ai-costs')).status, 403);
});
