import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';

// Alle Werte sind erfunden.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gp-lose-'));
process.env.DB_PATH = path.join(dir, 't.db');
process.env.APP_ENCRYPTION_KEY = Buffer.alloc(32, 1).toString('base64');
const { db, asPerson } = await import('../src/db.js');
const { applyBands, bandPlace, bandTimeline, checkTips, cleanBands, isLoseGoal, loseRouter, plateOf, ratioOk } = await import('../src/lose.js');
const { goalsRouter } = await import('../src/goals.js');
test.after(() => { db.close(); fs.rmSync(dir, { recursive: true, force: true }); });

test('Abnehmziel nur wenn das Ziel unter dem Start liegt', () => {
  assert.equal(isLoseGoal({ start_value: 80, target: 75 }), true);
  assert.equal(isLoseGoal({ start_value: 75, target: 80 }), false);
  assert.equal(isLoseGoal(null), false);
});

test('Bandbreite und Soll-Aufteilung prüfen', () => {
  assert.deepEqual(cleanBands({ bands: [{ parameter: 'Eiweiss (Ernährung)', low: 90, high: 140, share: 30 }, { parameter: 'Fett (Ernährung)', share: 30 }, { parameter: 'Kohlenhydrate (Ernährung)', share: 40 }] }).bands.map((b) => b.parameter), ['Eiweiss (Ernährung)', 'Fett (Ernährung)', 'Kohlenhydrate (Ernährung)']);
  assert.match(cleanBands({ bands: [{ parameter: 'Eiweiss (Ernährung)', share: 30 }] }).error, /Eiweiss, Fett und Kohlenhydrate/);
  assert.match(cleanBands({ bands: [{ parameter: 'Eiweiss (Ernährung)', share: 30 }, { parameter: 'Fett (Ernährung)', share: 30 }, { parameter: 'Kohlenhydrate (Ernährung)', share: 30 }] }).error, /100/);
  assert.match(cleanBands({ bands: [{ parameter: 'Eiweiss (Ernährung)', low: 140, high: 90 }] }).error, /Untergrenze/);
  assert.match(cleanBands({ bands: [{ parameter: 'TSH', low: 1 }] }).error, /gibt es nicht/);
});

test('Teller, Verhältnis und Lage in der Bandbreite', () => {
  const plate = plateOf({ 'Eiweiss (Ernährung)': 100, 'Kohlenhydrate (Ernährung)': 200, 'Fett (Ernährung)': 50 });
  assert.deepEqual(plate.share, { 'Eiweiss (Ernährung)': 25, 'Kohlenhydrate (Ernährung)': 48, 'Fett (Ernährung)': 27 });
  assert.equal(ratioOk(plate.share, { 'Eiweiss (Ernährung)': 25, 'Kohlenhydrate (Ernährung)': 45, 'Fett (Ernährung)': 30 }), true);
  assert.equal(bandPlace(90, 80, 140), 'in');
  const series = applyBands([{ parameter: 'Eiweiss (Ernährung)', points: [{ day: '2026-03-01', value: 70 }] }], [{ parameter: 'Eiweiss (Ernährung)', low: 80, high: 140 }]);
  assert.equal(series[0].band, true);
  assert.equal(series[0].points[0].out, true);
  assert.deepEqual(bandTimeline(
    [{ parameter: 'Eiweiss (Ernährung)', low: 80, high: 140 }],
    [{ day: '2026-03-01', values: { 'Eiweiss (Ernährung)': 70 } }, { day: '2026-03-02', values: { 'Eiweiss (Ernährung)': 90 } }],
  ), [
    { lane: 'ernaehrung', day: '2026-03-01', label: 'Eiweiss unter der Bandbreite' },
    { lane: 'ernaehrung', day: '2026-03-02', label: 'Eiweiss in der Bandbreite' },
  ]);
});

test('Coach-Tipps ohne Grundlage oder mit Dosis fallen weg', () => {
  const input = [{ id: 'Z1', typ: 'ziel' }];
  const ok = checkTips(JSON.stringify({ empfehlungen: [{ kategorie: 'ernaehrung', titel: 'Mehr Gemüse', text: 'Iss öfter Gemüse zum Essen.', basis: ['Z1'] }] }), input);
  assert.equal(ok.items.length, 1);
  const drop = checkTips(JSON.stringify({ empfehlungen: [
    { kategorie: 'ernaehrung', titel: 'Ohne Bezug', text: 'Trink mehr Wasser.', basis: ['X'] },
    { kategorie: 'lebensstil', titel: 'Dosis', text: 'Passe die Dosis an.', basis: ['Z1'] },
  ] }), input);
  assert.equal(drop.items.length, 0);
  assert.equal(drop.omitted, 2);
});

test('Über die Schnittstelle: Bandbreite, Teller nur beim Abnehmen, zwei Personen', async (t) => {
  db.exec('INSERT INTO main.persons (id) VALUES (2)');
  let who = 1;
  const srv = express().use((req, res, next) => asPerson(who, next)).use('/api', goalsRouter, loseRouter).listen(0);
  t.after(() => srv.close());
  const call = async (method, p, body) => {
    const r = await fetch(`http://127.0.0.1:${srv.address().port}/api${p}`, { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
    return { code: r.status, ...(await r.json()) };
  };
  const food = db.prepare("INSERT INTO main.measurements (measured_on, parameter, value, unit, source, person_id) VALUES (?, ?, ?, ?, 'apple', 1)");
  food.run('2026-03-01', 'Energie (Ernährung)', 1800, 'kcal');
  food.run('2026-03-01', 'Eiweiss (Ernährung)', 90, 'g');
  food.run('2026-03-01', 'Kohlenhydrate (Ernährung)', 180, 'g');
  food.run('2026-03-01', 'Fett (Ernährung)', 60, 'g');

  const empty = await call('GET', '/nutrition');
  assert.equal(empty.lose, false);
  assert.equal(empty.plate, null);
  assert.equal(empty.weight, null);
  assert.deepEqual(empty.profile, { height_cm: null, birth_date: null, sex: null });
  db.prepare("INSERT INTO main.profile (key, value, person_id) VALUES ('height_cm', '180', 1), ('birth_date', '1990-01-01', 1), ('sex', 'männlich', 1)").run();
  assert.deepEqual((await call('GET', '/nutrition')).profile, { height_cm: 180, birth_date: '1990-01-01', sex: 'männlich' });
  assert.deepEqual(empty.days, [{ day: '2026-03-01', values: { 'Energie (Ernährung)': 1800, 'Eiweiss (Ernährung)': 90, 'Kohlenhydrate (Ernährung)': 180, 'Fett (Ernährung)': 60 } }]);

  const saved = await call('PUT', '/nutrition/bands', { bands: [
    { parameter: 'Energie (Ernährung)', low: 1500, high: 2200 },
    { parameter: 'Eiweiss (Ernährung)', low: 80, high: 140, share: 30 },
    { parameter: 'Fett (Ernährung)', low: 40, high: 80, share: 30 },
    { parameter: 'Kohlenhydrate (Ernährung)', low: 120, high: 220, share: 40 },
  ] });
  assert.equal(saved.code, 200);
  assert.equal(saved.bands.length, 4);
  assert.equal((await call('PUT', '/nutrition/bands', { bands: [{ parameter: 'Eiweiss (Ernährung)', share: 30 }] })).code, 400);

  await call('PUT', '/goals/gewicht', { target: 75, start: 82 });
  const lose = await call('GET', '/nutrition');
  assert.equal(lose.lose, true);
  assert.equal(lose.protein.enough, true);
  assert.equal(lose.plate.soll['Eiweiss (Ernährung)'], 30);
  assert.equal(lose.plate.ist.share['Eiweiss (Ernährung)'] + lose.plate.ist.share['Fett (Ernährung)'] + lose.plate.ist.share['Kohlenhydrate (Ernährung)'], 100);
  assert.equal((await call('GET', '/goals')).lose.protein.enough, true);

  who = 2;
  const other = await call('GET', '/nutrition');
  assert.equal(other.lose, false);
  assert.deepEqual(other.bands, []);
  assert.deepEqual(other.days, []);
  assert.deepEqual(other.profile, { height_cm: null, birth_date: null, sex: null });
  assert.equal((await call('POST', '/lose-tips', {})).code, 400);
  who = 1;
  assert.equal((await call('GET', '/nutrition')).bands.length, 4);
});
