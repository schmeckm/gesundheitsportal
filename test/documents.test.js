import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import { PDFDocument } from '@cantoo/pdf-lib';
import { jpegRotation, mergeOriginals } from '../src/export-pdf.js';

// Einfarbiges Bild, 6 mal 4 Punkte, laut EXIF um 90 Grad gedreht aufgenommen
const JPEG = Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/4QAiRXhpZgAATU0AKgAAAAgAAQESAAMAAAABAAYAAAAAAAD/2wBDABsSFBcUERsXFhceHBsgKEIrKCUlKFE6PTBCYFVlZF9VXVtqeJmBanGQc1tdhbWGkJ6jq62rZ4C8ybqmx5moq6T/2wBDARweHigjKE4rK06kbl1upKSkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKT/wAARCAAEAAYDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAT/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAABAX/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCEAdYf/9k=', 'base64');
const PORT = 3985;
const URL_ = `http://127.0.0.1:${PORT}`;

async function pdf(pages, encrypted = false) {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pages; i++) doc.addPage([300, 400]);
  if (encrypted) doc.encrypt({ userPassword: '', ownerPassword: 'geheim' });
  return Buffer.from(await doc.save());
}
const sizes = async (buf) => (await PDFDocument.load(buf)).getPages().map((p) => { const s = p.getSize(); return s.width > s.height ? 'quer' : `hoch ${Math.round(s.height)}`; });

test('Originale zusammenfügen: Reihenfolge, gedrehte Fotos, geschützte und kaputte Dateien', async () => {
  assert.equal(jpegRotation(JPEG), 90);
  assert.equal(jpegRotation(Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0xff])), 0);
  const [two, locked] = [await pdf(2), await pdf(1, true)];
  const ok = await mergeOriginals([{ id: 1, read: () => JPEG }, { id: 2, read: () => two }, { id: 3, read: () => locked }]);
  assert.deepEqual(ok.failed, []);
  // Das quer gespeicherte Foto steht im Hochformat
  assert.deepEqual(await sizes(ok.pdf), ['hoch 842', 'hoch 400', 'hoch 400', 'hoch 400']);
  const bad = await mergeOriginals([{ id: 1, read: () => JPEG }, { id: 7, read: () => Buffer.from('kein PDF') }, { id: 8, read: () => { throw new Error('weg'); } }]);
  assert.deepEqual([bad.pdf, bad.failed], [null, [7, 8]]);
});

test('Dokumentenliste, Vorschaubild, Export und Angaben zum Befund', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gp-docs-'));
  const env = {
    PATH: process.env.PATH, DB_PATH: path.join(dir, 't.db'), SCAN_DIR: path.join(dir, 'scans'), PORT: String(PORT), APP_USER: 'test', APP_PASSWORD: 'erstes-passwort',
    APP_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64'), ANTHROPIC_API_KEY: 'test', MOCK_REPLY: path.join(dir, 'reply'), MOCK_LOG: path.join(dir, 'log'),
  };
  // Alle Werte sind erfunden
  fs.writeFileSync(env.MOCK_REPLY, JSON.stringify({
    doc_date: '2020-03-01', provider: 'Praxis Muster', lab: 'Labor Muster', doc_type: 'Laborbefund', notes: '', findings: ['Testauffälligkeit'],
    values: [
      { parameter: 'Testwert Z', value: 0.5, value_text: '< 0,5', unit: 'mg/l', ref_low: 1, ref_high: 5, measured_on: null },
      { parameter: 'Testwert A', value: null, value_text: 'negativ', measured_on: null },
      { parameter: 'Testwert B', value: 3, unit: 'mg/l', measured_on: '2020-02-28' },
    ],
  }));
  const srv = spawn(process.execPath, ['--import', './test/mock-anthropic.mjs', '--import', './test/agreed.mjs', 'src/server.js'], { env, stdio: 'ignore' });
  let db;
  t.after(() => { db?.close(); srv.kill(); fs.rmSync(dir, { recursive: true, force: true }); });
  for (let i = 0; i < 300; i++) { try { await fetch(`${URL_}/healthz`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }

  let cookie = '';
  const raw = (method, p, body, type = 'application/json') => fetch(URL_ + p, { method, headers: { cookie, ...(body && { 'content-type': type }) }, body });
  const call = async (method, p, body) => { const r = await raw(method, p, body && JSON.stringify(body)); return { status: r.status, headers: r.headers, body: await r.json() }; };
  for (const [m, p] of [['GET', '/api/documents/1'], ['GET', '/api/documents/1/thumb'], ['PUT', '/api/documents/1/thumb'], ['PATCH', '/api/documents/1'], ['POST', '/api/documents/export']]) assert.equal((await raw(m, p)).status, 401);
  cookie = (await call('POST', '/api/login', { username: 'test', password: 'erstes-passwort' })).headers.get('set-cookie').split(';')[0];

  const upload = async (content, name, type) => {
    const fd = new FormData();
    fd.append('file', new Blob([content], { type }), name);
    await fetch(`${URL_}/api/documents`, { method: 'POST', headers: { cookie }, body: fd });
  };
  await upload(JPEG, 'foto.jpg', 'image/jpeg');
  await upload(await pdf(2), 'zwei.pdf', 'application/pdf');

  // Liste: Der Titel folgt der Reihenfolge im Befund, gestrichene Werte zählen nicht
  const { draft } = (await call('GET', '/api/documents/1/review')).body;
  draft.values[0].removed = true;
  await call('PUT', '/api/documents/1/review', draft);
  const row = async (id) => (await call('GET', '/api/documents')).body.find((d) => d.id === id);
  let r = await row(1);
  assert.deepEqual([r.status, r.first_parameter, r.value_count, r.has_thumb], ['review', 'Testwert A', 2, 0]);
  assert.equal((await call('PATCH', '/api/documents/1', { lab: 'x' })).status, 409);
  draft.values[0].removed = false;
  await call('POST', '/api/documents/1/confirm', draft);
  r = await row(1);
  assert.deepEqual([r.status, r.first_parameter, r.value_count], ['done', 'Testwert Z', 3]);

  // Vorschaubild liegt nur verschlüsselt in der Datenbank
  db = new Database(env.DB_PATH);
  assert.equal((await raw('GET', '/api/documents/1/thumb')).status, 404);
  assert.equal((await raw('PUT', '/api/documents/1/thumb', '<svg/>', 'image/jpeg')).status, 400);
  assert.equal((await raw('PUT', '/api/documents/99/thumb', JPEG, 'image/jpeg')).status, 404);
  assert.equal((await raw('PUT', '/api/documents/1/thumb', JPEG, 'image/jpeg')).status, 200);
  assert.ok(!db.prepare('SELECT thumb FROM documents WHERE id = 1').get().thumb.includes(JPEG.subarray(0, 20)));
  const thumb = await raw('GET', '/api/documents/1/thumb');
  assert.equal(thumb.headers.get('content-type'), 'image/jpeg');
  assert.deepEqual(Buffer.from(await thumb.arrayBuffer()), JPEG);

  // Export in der verlangten Reihenfolge
  const out = await raw('POST', '/api/documents/export', JSON.stringify({ ids: [2, 1] }));
  assert.equal(out.headers.get('content-type'), 'application/pdf');
  assert.deepEqual(await sizes(Buffer.from(await out.arrayBuffer())), ['hoch 400', 'hoch 400', 'hoch 842']);
  assert.equal((await call('POST', '/api/documents/export', { ids: [] })).status, 400);
  assert.equal((await call('POST', '/api/documents/export', { ids: [99] })).status, 404);

  // Angaben korrigieren: Das Datum zieht die Werte mit, die es bisher auch hatten
  const doc = (await call('GET', '/api/documents/1')).body;
  assert.deepEqual([doc.lab, doc.findings, doc.stored_path], ['Labor Muster', ['Testauffälligkeit'], undefined]);
  assert.equal((await call('PATCH', '/api/documents/1', { doc_date: '2999-01-01' })).status, 400);
  assert.deepEqual((await call('PATCH', '/api/documents/1', { doc_date: '2020-03-05', lab: 'Labor Neu', notes: 'Notiz', provider: 'Praxis Muster', status: 'error' })).body, { changed: 3 });
  assert.deepEqual(db.prepare('SELECT measured_on, lab FROM measurements ORDER BY id').all().map((m) => `${m.measured_on} ${m.lab}`), ['2020-03-05 Labor Neu', '2020-03-05 Labor Neu', '2020-02-28 Labor Neu']);
  assert.equal((await row(1)).status, 'done');
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM audit_log WHERE source = 'manuell'").get().n, 5);

  // Werte korrigieren: Text bleibt möglich, "< 0,5" verschwindet mit der neuen Zahl
  const value = (id) => { const v = db.prepare('SELECT value, value_text FROM measurements WHERE id = ?').get(id); return [v.value, v.value_text]; };
  assert.deepEqual((await call('PATCH', '/api/values/1', { value: '< 0,5', unit: 'mg/l' })).body, { changed: 0 });
  await call('PATCH', '/api/values/1', { value: '0,7' });
  await call('PATCH', '/api/values/2', { value: 'positiv' });
  assert.deepEqual([value(1), value(2)], [[0.7, null], [null, 'positiv']]);
  for (const bad of [{ value: '' }, { measured_on: '' }, { measured_on: '2020-02-31' }, { ref_low: 'abc' }]) assert.equal((await call('PATCH', '/api/values/1', bad)).status, 400);
});
