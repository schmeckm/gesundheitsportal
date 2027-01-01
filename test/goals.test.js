import './test-key.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';

// Alle Werte sind erfunden.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gp-ziel-'));
process.env.DB_PATH = path.join(dir, 't.db');
const { db, asPerson } = await import('../src/db.js');
const { cleanGoal, goalView, goalsRouter, MIN_DAYS, WINDOW } = await import('../src/goals.js');
const { latestEnd, reviewWaiting, weekReview, weekReviewRouter, ROWS } = await import('../src/week-review.js');
const { groupDays } = await import('../src/day-values.js');
const { addDays, localNow } = await import('../src/calendar.js');
const { FORMULAS } = await import('../client/src/formulas.js');
test.after(() => { db.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const TODAY = '2027-01-10'; // ein Sonntag
const day = (n) => addDays(TODAY, -n);
const rows = (parameter, unit, list) => list.map(([n, value]) => ({ day: day(n), parameter, unit, value }));
const data = (list, last = TODAY, first = '2026-01-01') => ({ days: groupDays(list), first, last });
const span = (from, to, value) => Array.from({ length: from - to + 1 }, (_, i) => [from - i, value]);

test('Ziel prüfen', () => {
  assert.deepEqual(cleanGoal('gewicht', { target: 75, start: 80.04 }), { goal: { metric: 'gewicht', target: 75, start_value: 80 } });
  assert.deepEqual(cleanGoal('schritte', { target: 8000, start: 1 }).goal.start_value, null);
  assert.match(cleanGoal('gewicht', { target: 80, start: 80.01 }).error, /gleich/);
  for (const [m, b] of [['toString', { target: 5 }], ['schlaf', { target: '8' }], ['schlaf', { target: 80 }], ['gewicht', { target: 70 }], ['schlaf', null]]) assert.ok(cleanGoal(m, b).error, m);
});

test('Gewicht: Weg vom Start zum Ziel, in beide Richtungen, erst am Ziel 100 %', () => {
  const view = (start_value, target, now) => goalView({ metric: 'gewicht', start_value, target }, data(rows('Gewicht', 'kg', [[9, 99], [2, now], [-1, 50]])), TODAY);
  assert.partialDeepStrictEqual(view(80, 75, 78), { now: 78, to: day(2), percent: 40, reached: false });
  assert.partialDeepStrictEqual(view(60, 65, 63), { percent: 60, reached: false });
  assert.partialDeepStrictEqual(view(80, 75, 75.1), { percent: 98, reached: false });
  assert.partialDeepStrictEqual(view(80, 75, 74), { percent: 100, reached: true });
  assert.partialDeepStrictEqual(view(80, 75, 82), { percent: 0, reached: false });
  assert.match(goalView({ metric: 'gewicht', start_value: 80, target: 75 }, data([]), TODAY).missing, /Noch kein Gewicht/);
});

test('Tagesziele: 7 Tage, der letzte Apple-Tag zählt nur beim Schlaf', () => {
  const steps = goalView({ metric: 'schritte', target: 8000 }, data(rows('Schritte', 'Schritte', [[0, 10], ...span(7, 1, 6000), [8, 90000]])), TODAY);
  assert.partialDeepStrictEqual(steps, { now: 6000, percent: 75, days: 7, from: day(7), to: day(1) });
  const sleep = goalView({ metric: 'schlaf', target: 8 }, data(rows('Schlaf', 'min', span(6, 0, 480))), TODAY);
  assert.partialDeepStrictEqual(sleep, { now: 8, percent: 100, reached: true, from: day(6), to: TODAY });
  const few = goalView({ metric: 'schlaf', target: 8 }, data(rows('Schlaf', 'h', span(1, 0, 8))), TODAY);
  assert.partialDeepStrictEqual(few, { now: null, percent: null, days: 2 });
  assert.match(goalView({ metric: 'schlaf', target: 8 }, { days: groupDays([]), first: null, last: null }, TODAY).missing, /Apple Health/);
});

test('Trainingsminuten: Summe, nur wenn Apple-Daten alle 7 Tage abdecken', () => {
  const list = rows('Trainingsminuten', 'min', [[0, 500], [1, 30], [4, 45]]);
  assert.partialDeepStrictEqual(goalView({ metric: 'training', target: 150 }, data(list), TODAY), { now: 75, percent: 50 });
  assert.match(goalView({ metric: 'training', target: 150 }, data(list, TODAY, day(5)), TODAY).missing, /ganzen Tage/);
});

test('Woche: Sonntag bis Samstag, ab Sonntag fertig', () => {
  assert.equal(latestEnd('2027-01-10'), '2027-01-09');
  assert.equal(latestEnd('2027-01-09'), '2027-01-02');
  assert.equal(latestEnd('2027-01-11'), '2027-01-09');
});

test('Rückblick: Unterschiede aus gerundeten Werten, zu wenige Tage ohne Zahl', () => {
  const end = day(1);
  const list = [
    ...rows('Schlaf', 'h', [...span(14, 8, 6.54), ...span(7, 1, 7.26), [0, 1], [15, 1]]),
    ...rows('Schritte', 'Schritte', [...span(14, 8, 5000), ...span(7, 1, 7000)]),
    ...rows('Trainingsminuten', 'min', [[14, 30], [8, 30], [3, 100]]),
    ...rows('Gewicht', 'kg', [[10, 80], [2, 79.5]]),
    ...rows('Energie', undefined, [...span(14, 12, 3), ...span(3, 2, 4)]),
  ];
  const r = weekReview(data(list), end);
  const by = Object.fromEntries(r.rows.map((x) => [x.parameter, x]));
  assert.deepEqual([r.week, r.before], [[day(7), day(1)], [day(14), day(8)]]);
  assert.partialDeepStrictEqual(by.Schlaf, { before: { days: 7, value: 6.5 }, now: { days: 7, value: 7.3 }, diff: 0.8 });
  assert.deepEqual([by.Schritte.diff, by.Trainingsminuten.diff, by.Gewicht.diff], [2000, 40, -0.5]);
  assert.partialDeepStrictEqual(by.Energie, { before: { value: 3 }, now: { days: 2, value: null }, diff: null });
  // Import am Samstag: Schritte ohne diesen Tag, Trainingsminuten noch nicht
  const early = Object.fromEntries(weekReview(data(list, end), end).rows.map((x) => [x.parameter, x]));
  assert.equal(early.Schritte.now.days, 6);
  assert.deepEqual(early.Trainingsminuten.now, { days: 1, value: null, partial: true });
  assert.equal(weekReview(data([]), end).any, false);
});

test('Über die Schnittstelle: zwei Personen, Ändern, Löschen, Gesehen', async (t) => {
  db.exec('INSERT INTO main.persons (id) VALUES (2)');
  let who = 1;
  const srv = express().use((req, res, next) => asPerson(who, next)).use('/api', goalsRouter, weekReviewRouter).listen(0);
  t.after(() => srv.close());
  const call = async (method, p, body) => {
    const r = await fetch(`http://127.0.0.1:${srv.address().port}/api${p}`, { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
    return { status: r.status, ...(await r.json()) };
  };
  const today = localNow().slice(0, 10);
  const end = latestEnd(today);
  const weigh = db.prepare("INSERT INTO main.entries (kind, name, at, value, unit, person_id) VALUES ('vital', 'Gewicht', ?, ?, 'kg', 1)");
  weigh.run(`${addDays(end, -7)}T08:00`, 80);
  weigh.run(`${end}T08:00`, 78);

  const made = await call('PUT', '/goals/gewicht', { target: 75, start: 80 });
  assert.partialDeepStrictEqual(made, { weight: { day: end, value: 78 }, goals: [{ target: 75, percent: 40 }] });
  db.exec("UPDATE main.goals SET start_day = '2026-01-01'");
  assert.equal((await call('PUT', '/goals/gewicht', { target: 76, start: 80 })).goals[0].start_day, '2026-01-01');
  assert.equal((await call('PUT', '/goals/gewicht', { target: 76, start: 81 })).goals[0].start_day, today);
  assert.equal((await call('PUT', '/goals/quatsch', { target: 76 })).status, 400);

  assert.equal((await call('GET', '/week-review')).rows.find((r) => r.parameter === 'Gewicht').diff, -2);
  for (const bad of ['2027-01-03', addDays(end, 7), 'x']) assert.equal((await call('GET', `/week-review?end=${bad}`)).status, 400, bad);
  assert.equal(asPerson(1, () => reviewWaiting(today)), true);

  who = 2;
  assert.deepEqual((await call('GET', '/goals')).goals, []);
  await call('DELETE', '/goals/gewicht');
  await call('PUT', '/week-review/seen');
  assert.equal(asPerson(2, () => reviewWaiting(today)), false);
  who = 1;
  assert.equal((await call('GET', '/goals')).goals.length, 1);
  assert.equal(asPerson(1, () => reviewWaiting(today)), true);
  await call('PUT', '/week-review/seen');
  assert.equal(asPerson(1, () => reviewWaiting(today)), false);
  assert.equal(asPerson(1, () => reviewWaiting(addDays(today, 7))), false); // neue Woche ohne Werte
  assert.deepEqual((await call('DELETE', '/goals/gewicht')).goals, []);
});

test('Die Formel-Hilfe nennt dieselben Mindestzahlen wie die Rechnung', () => {
  assert.ok(FORMULAS['ziel-tageswerte'].text.includes(`letzten ${WINDOW} Tagen`) && FORMULAS['ziel-tageswerte'].text.includes(`mindestens ${MIN_DAYS} Tage`));
  const min = (p) => ROWS.find((r) => r.parameter === p).min;
  assert.deepEqual(['Schlaf', 'Schritte', 'Energie', 'Gewicht'].map(min), [3, 3, 3, 1]);
  assert.ok(FORMULAS.wochenrueckblick.text.includes('mindestens 3 Tage mit Werten, das Gewicht einen'));
});
