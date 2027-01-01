import './test-key.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';

// Personen und Daten sind erfunden
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gp-vors-'));
process.env.DB_PATH = path.join(dir, 't.db');
const { db, asPerson } = await import('../src/db.js');
const { buildPlan, addMonths, ageOn, preventionReminders, preventionTodo, preventionRouter } = await import('../src/prevention.js');
test.after(() => { db.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const TODAY = '2027-01-05';
const shot = (given_on, name, ...diseases) => ({ given_on, name, diseases });
const plan = (birth, x = {}) => buildPlan({ birth, sex: 'männlich', today: TODAY, ...x });
const item = (key, birth, x) => plan(birth, x).items.find((i) => i.key === key);
const due = (key, birth, x) => { const i = item(key, birth, x); return [i.status, i.due]; };

test('Alter und Monate', () => {
  assert.equal(ageOn('1977-01-05', TODAY), 50);
  assert.equal(ageOn('1977-01-06', TODAY), 49);
  assert.equal(addMonths('2024-08-31', 6), '2025-02-28');
  assert.equal(addMonths('2024-02-29', 12), '2025-02-28');
});

test('Wer bekommt was: Alter, Jahrgang, Geschlecht', () => {
  const keys = (birth, sex) => plan(birth, { sex }).items.filter((i) => i.state === 'plan').map((i) => i.key);
  assert.deepEqual(keys('2000-06-01', 'weiblich'), ['blutdruck', 'zervix', 'dt', 'keuchhusten', 'mmr', 'varizellen', 'hpv']);
  assert.deepEqual(keys('1975-06-01', 'männlich'), ['blutdruck', 'lipide', 'zucker', 'darm', 'dt', 'mmr']);
  assert.deepEqual(keys('1975-06-01', 'weiblich'), ['blutdruck', 'lipide', 'zucker', 'darm', 'mammografie', 'zervix', 'dt', 'mmr']);
  assert.deepEqual(keys('1950-06-01', 'männlich'), ['blutdruck', 'dt', 'grippe', 'covid', 'zoster', 'pneumokokken', 'rsv']);
  assert.ok(!keys('1963-06-01').includes('mmr'));
  assert.ok(keys('1964-06-01').includes('mmr'));
  assert.deepEqual(plan('2010-01-01').items, []); // unter 18
  assert.equal(plan('1975-06-01', { sex: undefined }).sexMissing, true);
  // Divers: organbezogene Untersuchungen zur Auswahl statt geraten
  assert.deepEqual(plan('1975-06-01', { sex: 'divers' }).items.filter((i) => i.state === 'frage').map((i) => i.key), ['mammografie', 'zervix', 'prostata', 'lunge', 'fsme']);
  assert.deepEqual(plan('1975-06-01').later.map((i) => [i.name, i.year])[0], ['Grippe', 2040]);
});

test('Starrkrampf: mit 25, 45 und 65, danach alle 10 Jahre', () => {
  const at = (birth, ...days) => due('dt', birth, { vaccinations: days.map((d) => shot(d, 'Test', 'diphtherie', 'tetanus')) });
  assert.deepEqual(at('1980-06-01'), ['offen', null]);
  assert.deepEqual(at('1980-06-01', '1994-03-01'), ['faellig', '2005-06-01']);
  assert.deepEqual(at('1980-06-01', '2005-07-01'), ['faellig', '2025-07-01']);
  assert.deepEqual(at('1980-06-01', '2025-07-01'), ['ok', '2045-06-01']); // mit 65, nicht erst nach 20 Jahren
  assert.deepEqual(at('1950-06-01', '2017-02-01'), ['bald', '2027-02-01']);
  assert.deepEqual(at('1980-06-01', '2005'), ['faellig', '2015-01-01']); // nur Jahr bekannt: früher erinnern
  // Nur gegen Starrkrampf reicht nicht
  assert.equal(item('dt', '1980-06-01', { vaccinations: [shot('2020-01-01', 'Test', 'tetanus')] }).status, 'offen');
});

test('Impfserien, Saison und Produkte', () => {
  const v = (...xs) => ({ vaccinations: xs });
  const mmr = (d) => shot(d, 'Test', 'masern', 'mumps', 'roeteln');
  assert.partialDeepStrictEqual(item('mmr', '1980-06-01', v(mmr('2026-12-20'))), { status: 'bald', due: '2027-01-20', doses: [1, 2] });
  assert.equal(item('mmr', '1980-06-01', v(mmr('1981-09-01'), mmr('1985-09-01'))).status, 'erledigt');
  assert.deepEqual(item('hpv', '2002-06-01', v(shot('2015-01-01', 'G', 'hpv'))).doses, [1, 2]);
  assert.deepEqual(item('hpv', '2002-06-01', v(shot('2019-01-01', 'G', 'hpv'))).doses, [1, 3]);
  // FSME steht erst nach der Entscheidung oder mit einem Eintrag im Plan
  assert.equal(item('fsme', '1980-06-01').state, 'frage');
  assert.equal(item('fsme', '1980-06-01', { settings: { fsme: 'an' } }).state, 'plan');
  const ticks = ['2014-03-01', '2014-04-01', '2014-12-01'].map((d) => shot(d, 'Encepur', 'fsme'));
  assert.partialDeepStrictEqual(item('fsme', '1980-06-01', v(...ticks)), { state: 'plan', status: 'faellig', due: '2024-12-01' });
  assert.equal(item('fsme', '1980-06-01', { ...v(...ticks), settings: { fsme: 'aus' } }).state, 'aus');

  const flu = (today, last) => { const i = plan('1950-06-01', { today, ...v(...(last ? [shot(last, 'Test', 'grippe', 'covid')] : [])) }).items; return ['grippe', 'covid'].map((k) => i.find((x) => x.key === k)).map((x) => [x.status, x.due]); };
  assert.deepEqual(flu('2026-10-20'), [['faellig', '2026-10-15'], ['faellig', '2026-10-15']]);
  assert.deepEqual(flu('2026-10-20', '2026-09-28'), [['ok', '2027-10-15'], ['ok', '2027-10-15']]);
  assert.deepEqual(flu('2027-01-05', '2026-11-01'), [['ok', '2027-10-15'], ['ok', '2027-10-15']]);
  assert.deepEqual(flu('2026-10-01', '2026-06-01'), [['bald', '2026-10-15'], ['ok', '2026-12-01']]); // 6 Monate Abstand

  assert.equal(item('zoster', '1950-06-01', v(shot('2015-01-01', 'Zostavax', 'zoster'))).status, 'offen');
  assert.equal(item('pneumokokken', '1950-06-01', v(shot('2020-01-01', 'Prevenar 13', 'pneumokokken'))).status, 'offen');
  assert.equal(item('pneumokokken', '1950-06-01', v(shot('2026-01-01', 'Prevenar 20', 'pneumokokken'))).status, 'erledigt');
  assert.equal(item('keuchhusten', '2000-06-01', v(shot('2014-01-01', 'Test', 'keuchhusten'))).status, 'offen'); // als Jugendliche zählt nicht
});

test('Untersuchungen: Abstände, Altersgrenze, Daten aus dem Portal', () => {
  const rec = (key, done_on, way = null) => ({ records: [{ id: 1, item: key, done_on, way }] });
  assert.deepEqual(due('blutdruck', '1995-06-01', rec('blutdruck', '2025-01-10')), ['ok', '2028-01-10']);
  assert.deepEqual(due('blutdruck', '1987-06-01', rec('blutdruck', '2026-12-01')), ['ok', '2027-12-01']);
  assert.deepEqual(due('blutdruck', '1970-06-01', { data: { blutdruck: '2025-12-01' } }), ['faellig', '2026-12-01']);
  assert.deepEqual(due('darm', '1970-06-01', rec('darm', '2020-03-01', 'spiegelung')), ['ok', '2030-03-01']);
  assert.deepEqual(due('darm', '1970-06-01', rec('darm', '2020-03-01', 'stuhltest')), ['faellig', '2022-03-01']);
  // Nach der Darmspiegelung mit 70 steht bis 75 keine mehr an
  assert.deepEqual(due('darm', '1955-06-01', rec('darm', '2025-07-01', 'spiegelung')), ['erledigt', null]);
});

test('Eintragen, abwählen, Erinnerung und To-do', async (t) => {
  const srv = express().use((req, res, next) => asPerson(1, next)).use('/api', preventionRouter).listen(0);
  t.after(() => srv.close());
  const call = async (method, p, body) => {
    const r = await fetch(`http://127.0.0.1:${srv.address().port}/api/prevention${p}`, { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
    return { status: r.status, body: await r.json() };
  };
  const remind = () => asPerson(1, () => preventionReminders(TODAY));
  assert.deepEqual(asPerson(1, () => preventionTodo(TODAY)), { birth: false, open: 0 });
  assert.equal((await call('GET', '')).body.birth, false);

  db.exec("INSERT INTO main.profile (key, value, person_id) VALUES ('birth_date', '1970-06-01', 1), ('sex', 'männlich', 1)");
  assert.deepEqual(asPerson(1, () => preventionTodo(TODAY)), { birth: true, open: 6 });
  assert.deepEqual(remind(), []); // ohne Datum wird nicht gemahnt

  db.exec("INSERT INTO main.measurements (measured_on, parameter, value, source, person_id) VALUES ('2026-05-01', 'LDL', 3, 'lab', 1), ('2023-12-20', 'HbA1c', 5, 'lab', 1)");
  for (const bad of [{ item: 'dt', done_on: '2020' }, { item: 'darm', done_on: '2020' }, { item: 'darm', done_on: '2020', way: 'toString' }, { item: 'blutdruck', done_on: '2999' }, { item: 'blutdruck', done_on: 'x' }]) assert.equal((await call('POST', '/records', bad)).status, 400);
  const { body } = await call('POST', '/records', { item: 'darm', done_on: '03.2020', way: 'stuhltest' });
  const darm = body.items.find((i) => i.key === 'darm');
  assert.partialDeepStrictEqual(darm, { last: { day: '2020-03', text: 'Test auf Blut im Stuhl' }, status: 'faellig' });
  assert.deepEqual(remind(), ['Vorsorge Blutzucker (Diabetes): fällig seit 20.12.2026. Siehe Akte, Vorsorge.', 'Vorsorge Darmkrebs-Vorsorge: fällig seit 01.03.2022. Siehe Akte, Vorsorge.']);

  // Ein eingetragener Termin übernimmt das Erinnern
  db.exec("INSERT INTO main.checkups (name, due_on, person_id) VALUES ('Darmkrebs-Vorsorge', '2027-02-01', 1)");
  assert.equal(remind().length, 1);
  assert.equal((await call('PUT', '/items/zucker', { state: 'aus' })).status, 200);
  assert.deepEqual(remind(), []);
  assert.equal((await call('PUT', '/items/zucker', { state: 'weg' })).status, 400);
  assert.equal((await call('DELETE', `/records/${darm.entries[0].id}`)).body.items.find((i) => i.key === 'darm').status, 'offen');
  assert.deepEqual(db.prepare("SELECT field FROM main.audit_log WHERE entity = 'prevention'").all().map((r) => r.field), ['neu', 'gelöscht']);
});
