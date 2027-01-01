import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PDFDocument } from '@cantoo/pdf-lib';
import { extractText, getDocumentProxy } from 'unpdf';

// Praxen, Werte und Mails sind erfunden, Google ist nachgebaut
const PORT = 4098;
const URL_ = `http://localhost:${PORT}`;

test('An Praxis senden: PDF mit Passwort, Versand nur nach Bestätigung, nie doppelt', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gp-praxis-'));
  const f = (n, content = '') => { const p = path.join(dir, n); fs.writeFileSync(p, content); return p; };
  const env = {
    PATH: process.env.PATH, DB_PATH: path.join(dir, 't.db'), SCAN_DIR: path.join(dir, 'scans'), PORT: String(PORT), APP_USER: 'test', APP_PASSWORD: 'erstes-passwort',
    APP_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64'), ANTHROPIC_API_KEY: 'test', MOCK_LOG: f('ai'), GOOGLE_LOG: f('google'), GOOGLE_STATE: f('state'),
    MOCK_REPLY: f('reply', JSON.stringify({ doc_date: '2020-03-01', doc_type: 'Laborbefund', values: [{ parameter: 'Testwert', value: 1 }] })),
  };
  const mode = (s) => fs.writeFileSync(env.GOOGLE_STATE, s);
  const google = () => fs.readFileSync(env.GOOGLE_LOG, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l));
  const mails = () => google().filter((c) => c.path.endsWith('/messages/send'));
  const srv = spawn(process.execPath, ['--import', './test/mock-anthropic.mjs', '--import', './test/mock-google.mjs', '--import', './test/agreed.mjs', 'src/server.js'], { env, stdio: 'ignore' });
  t.after(() => { srv.kill(); fs.rmSync(dir, { recursive: true, force: true }); });
  for (let i = 0; i < 300; i++) { try { await fetch(`${URL_}/healthz`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }

  let cookie = '';
  const call = async (method, p, body) => {
    const r = await fetch(URL_ + p, { method, headers: { cookie, origin: URL_, ...(body && { 'content-type': 'application/json' }) }, body: body && JSON.stringify(body) });
    return { status: r.status, headers: r.headers, body: await r.json() };
  };
  const file = async (id) => { const r = await fetch(`${URL_}/api/practice-mail/${id}/file`, { headers: { cookie } }); return r.ok ? Buffer.from(await r.arrayBuffer()) : r.status; };
  assert.equal((await call('GET', '/api/practices')).status, 401);
  assert.equal((await call('POST', '/api/practice-mail', {})).status, 401);
  cookie = (await call('POST', '/api/login', { username: 'test', password: 'erstes-passwort' })).headers.get('set-cookie').split(';')[0];

  // Praxen
  for (const email of ['', 'praxis', 'a@b', 'a@b.ch, c@d.ch', 'a@b.ch\r\nBcc: c@d.ch', '<a@b.ch>', 'ä@b.ch']) assert.equal((await call('POST', '/api/practices', { name: 'Praxis', email })).status, 400, email);
  assert.equal((await call('POST', '/api/practices', { name: ' ', email: 'a@b.ch' })).status, 400);
  const { body: added } = await call('POST', '/api/practices', { name: 'Praxis Müster', email: 'praxis@beispiel.example' });
  assert.equal((await call('POST', '/api/practices', { name: 'Nochmal', email: 'Praxis@beispiel.example' })).status, 409);

  // Daten mit Zeichen, die den PDF-Standardschriften fehlen, und ein Befund als Original
  await call('POST', '/api/questions', { text: 'Ist γ-GT ≥ 50 ein Thema? 🙂' });
  await call('POST', '/api/values', { parameter: 'Testwert', value: '9', unit: 'µmol/l', measured_on: '2020-01-01' });
  const original = await PDFDocument.create();
  original.addPage([300, 300]).drawText('Originalseite');
  const fd = new FormData();
  fd.append('file', new Blob([await original.save()], { type: 'application/pdf' }), 'original.pdf');
  const doc = await (await fetch(`${URL_}/api/documents`, { method: 'POST', headers: { cookie }, body: fd })).json();

  // Auswahl prüfen
  for (const body of [{}, { sections: ['checkin'] }, { sections: ['gibtsnicht'] }, { documents: ['1'] }]) assert.equal((await call('POST', '/api/practice-mail', body)).status, 400);
  assert.equal((await call('POST', '/api/practice-mail', { sections: ['fragen'], documents: [doc.id, 999] })).status, 404, 'ein fehlender Befund darf nicht still wegfallen');

  // PDF: ohne Passwort zu, mit Passwort vollständig, Abgewähltes fehlt
  const prepare = async (body) => (await call('POST', '/api/practice-mail', body)).body;
  const first = await prepare({ sections: ['fragen'], documents: [doc.id], name: 'Test Person, 1.1.1970' });
  assert.match(first.password, /^[2-9A-HJKMNP-Z]{4}-[2-9A-HJKMNP-Z]{4}-[2-9A-HJKMNP-Z]{4}$/);
  assert.deepEqual([first.content, first.pages], ['Zusammenfassung und 1 Originalbefund', 2]);
  const pdf = await file(first.id);
  await assert.rejects(PDFDocument.load(pdf));
  await assert.rejects(PDFDocument.load(pdf, { password: 'falsch' }));
  assert.ok(!pdf.includes('Originalseite'));
  const { text } = await extractText(await getDocumentProxy(new Uint8Array(pdf), { password: first.password }), { mergePages: true });
  for (const s of ['Test Person, 1.1.1970', 'Ist γ-GT ≥ 50 ein Thema? □', 'Seite 1 von 1', 'Originalseite']) assert.ok(text.includes(s), `${s} fehlt in: ${text}`);
  assert.doesNotMatch(text, /Laborwerte im Verlauf|Testwert/);

  // Ein neuer Bericht ersetzt den alten, das Passwort wechselt
  const second = await prepare({ sections: ['labor'] });
  assert.notEqual(second.password, first.password);
  assert.equal(await file(first.id), 404);

  // Ohne Sendeerlaubnis geht nichts raus, der Bericht bleibt
  const mail = { practice_id: added.id, email: 'praxis@beispiel.example', subject: 'Unterlagen für die Praxis, mit einem ziemlich langen Betreff für Müller', text: 'Guten Tag\n\nGrüsse' };
  const send = (id, change) => call('POST', `/api/practice-mail/${id}/send`, { ...mail, ...change });
  assert.equal((await send(second.id)).status, 409);
  await call('PUT', '/api/gmail/client', { client_id: '1-a.apps.googleusercontent.com', client_secret: 'geheim' });
  const login = async (body) => new URL((await call('POST', '/api/gmail/login', body)).body.url).searchParams;
  const connect = async (q) => call('POST', '/api/gmail/connect', { state: q.get('state'), code: 'c' });
  assert.equal((await connect(await login({}))).status, 200);
  assert.equal((await send(second.id)).status, 409, 'Lesezugriff reicht nicht zum Senden');
  let q = await login({ send: true });
  assert.match(q.get('state'), /^send\./);
  assert.match(q.get('scope'), /gmail\.readonly .*gmail\.send openid email$/, 'die Leseerlaubnis bleibt erhalten');
  assert.match((await connect(q)).body.error, /nicht erlaubt/); // Haken beim Senden nicht gesetzt
  await call('POST', '/api/gmail/disconnect', {});

  // Nur Senden, ohne Lesezugriff
  mode('send');
  q = await login({ send: true });
  assert.equal(q.get('scope'), 'https://www.googleapis.com/auth/gmail.send openid email');
  assert.equal((await connect(q)).status, 200);
  assert.deepEqual((await call('GET', '/api/gmail')).body, { configured: true, connected: false, send: true, email: 'sender@example.com', expired: false });
  assert.equal((await call('POST', '/api/gmail/search', {})).status, 409);

  // Was nicht rausgehen darf
  assert.equal((await send(second.id, { practice_id: 999 })).status, 404);
  assert.equal((await send(second.id, { email: 'alt@beispiel.example' })).status, 409, 'bestätigt wurde eine andere Adresse');
  assert.match((await send(second.id, { text: `Passwort: ${second.password.replaceAll('-', ' ').toLowerCase()}` })).body.error, /Passwort/);
  assert.equal((await send(second.id, { text: ' ' })).status, 400);
  mode('limit');
  assert.equal(mails().length, 0);
  assert.equal((await send(second.id)).status, 429);

  // Senden: genau das geprüfte PDF, einmal
  mode('send');
  const checked = await file(second.id);
  const both = await Promise.all([send(second.id, { subject: `${mail.subject}\r\nBcc: fremd@beispiel.example` }), send(second.id)]);
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 404]);
  assert.equal(mails().length, 2, 'der abgelehnte Versuch und genau eine Mail');
  const { raw } = mails()[1].body;
  const [head] = raw.split('\r\n\r\n');
  assert.match(head, /^To: <praxis@beispiel\.example>\r\n/);
  assert.doesNotMatch(raw, /^(Bcc|Cc|From):/m);
  assert.ok(raw.split('\r\n').every((l) => l.length <= 78));
  const parts = raw.split(/\r\n--gp-[\da-f]+(?:--)?\r\n/).slice(1).map((p) => Buffer.from(p.split('\r\n\r\n')[1] || '', 'base64'));
  assert.equal(parts[0].toString(), 'Guten Tag\r\n\r\nGrüsse');
  assert.ok(parts[1].equals(checked));
  assert.ok(!raw.includes(second.password));
  assert.equal(await file(second.id), 404);
  const audit = (await call('GET', '/api/audit')).body[0];
  assert.deepEqual([audit.parameter, audit.field, audit.new_value], ['Bericht an Praxis Müster (praxis@beispiel.example)', 'gesendet', 'Zusammenfassung']);

  // Antwortet Google nicht, ist offen, ob die Mail raus ist. Kein zweiter Versuch mit demselben Bericht.
  const third = await prepare({ sections: ['labor'] });
  mode('timeout');
  const r = await send(third.id);
  assert.deepEqual([r.status, r.body.unclear], [502, true]);
  assert.equal(await file(third.id), 404);

  // Kein Passwort in der Datenbank
  const db = ['', '-wal'].map((s) => fs.readFileSync(env.DB_PATH + s, 'latin1')).join('');
  for (const p of [first, second, third]) assert.ok(!db.includes(p.password));
  assert.deepEqual((await call('DELETE', `/api/practices/${added.id}`)).body, []);
});
