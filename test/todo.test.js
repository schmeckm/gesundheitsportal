import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';

// Alle Daten sind erfunden.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gp-todo-'));
process.env.DB_PATH = path.join(dir, 't.db');
const { db, asPerson } = await import('../src/db.js');
const { todo, todoRouter } = await import('../src/todo.js');
test.after(() => { db.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const TODAY = '2027-01-05';
const get = () => asPerson(1, () => todo(TODAY));
const open = () => get().profile.filter((s) => !s.done).map((s) => s.key);

test('Leeres Portal: alles offen, nichts zu prüfen', () => {
  assert.deepEqual(open(), ['groesse', 'gewicht', 'blutdruck', 'befund', 'historie', 'medikamente']);
  assert.deepEqual(get().review, { count: 0, first: null, ornament: 0 });
  assert.equal(get().planned, false);
});

test('Profil füllt sich aus vorhandenen Daten', () => {
  db.exec(`
    INSERT INTO main.profile (key, value, person_id) VALUES ('height_cm', '180', 1);
    INSERT INTO main.measurements (measured_on, parameter, value, source, person_id) VALUES ('2027-01-01', 'Gewicht', 70, 'apple', 1);
  `);
  assert.deepEqual(open(), ['blutdruck', 'befund', 'historie', 'medikamente']); // Apple zählt nicht als Befund
  db.exec(`
    INSERT INTO main.entries (kind, name, at, value, value2, person_id) VALUES ('vital', 'Blutdruck', '2027-01-01T08:00', 120, 80, 1);
    INSERT INTO main.measurements (measured_on, parameter, value, source, person_id) VALUES ('2027-01-01', 'TSH', 2, 'lab', 1);
    INSERT INTO main.intakes (medication, taken_at, person_id) VALUES ('Testmittel', '2027-01-01T08:00', 1);
  `);
  assert.deepEqual(open(), ['historie']);
});

test('«Habe ich keine» abhaken und zurücknehmen, echte Einträge gehen vor', async (t) => {
  const srv = express().use((req, res, next) => asPerson(1, next)).use('/api', todoRouter).listen(0);
  t.after(() => srv.close());
  const put = (key, none) => fetch(`http://127.0.0.1:${srv.address().port}/api/todo/${key}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ none }) });
  const step = () => get().profile.find((s) => s.key === 'historie');
  assert.equal((await put('historie', true)).status, 200);
  assert.equal((await put('historie', true)).status, 200);
  assert.partialDeepStrictEqual(step(), { done: true, none: true });
  await put('historie', false);
  assert.partialDeepStrictEqual(step(), { done: false, none: false });
  await put('historie', true);
  db.exec("INSERT INTO main.diagnoses (name, status, person_id) VALUES ('Testdiagnose', 'verdacht', 1)");
  assert.partialDeepStrictEqual(step(), { done: true, none: false });
  for (const [key, none] of [['groesse', true], ['quatsch', true], ['historie', 'ja']]) assert.equal((await put(key, none)).status, 400);
});

test('Befunde zum Prüfen: neuester zuerst, Ornament getrennt', () => {
  const add = db.prepare("INSERT INTO main.documents (filename, mime, status, doc_date, origin, person_id) VALUES ('x.pdf', 'application/pdf', ?, ?, ?, 1)");
  add.run('review', '2026-01-01', null);
  const { lastInsertRowid: newest } = add.run('review', '2026-05-01', null);
  add.run('review', '2026-09-01', 'ornament');
  add.run('done', '2026-10-01', null);
  assert.deepEqual(get().review, { count: 2, first: newest, ornament: 1 });
});

test('Geplant ist nur ein offener Termin ab heute', () => {
  const add = (due, done) => db.prepare("INSERT INTO main.checkups (name, due_on, done_on, person_id) VALUES ('Kontrolle', ?, ?, 1)").run(due, done);
  add('2027-01-04', null);
  add('2027-02-01', '2027-01-02');
  add(null, null);
  assert.equal(get().planned, false);
  add(TODAY, null);
  assert.equal(get().planned, true);
});
