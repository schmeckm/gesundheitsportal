import test from 'node:test';
import assert from 'node:assert/strict';
import { rateCourse, rateCheckin, rateBoneCheckin, addCourse, summarize } from '../src/own-course.js';
import { buildBody } from '../src/organs.js';

// Alle Werte sind erfunden
const TODAY = '2025-06-30';
const day = (n) => new Date(Date.parse(TODAY) - n * 86400000).toISOString().slice(0, 10);
const days = (from, to, f) => Array.from({ length: to - from + 1 }, (_, i) => ({ day: day(from + i), value: f(from + i) }));
const usual = days(7, 36, (n) => 60 + (n % 2 ? 2 : -2));

test('Eigener Verlauf: übliche Schwankung ja, deutliche Änderung nein', () => {
  assert.deepEqual(rateCourse([...days(0, 6, () => 61), ...usual], TODAY), { letzte_7_tage: 61, mittel_30_tage: 60, schwankung: 2.03, letzter_tag: TODAY, weicht_ab: false });
  assert.equal(rateCourse([...days(0, 6, () => 63), ...usual], TODAY).weicht_ab, true);
  assert.equal(rateCourse([...days(0, 6, () => 57), ...usual], TODAY).weicht_ab, true);
  // Gleichbleibende Werte: Rundung löst nichts aus
  assert.equal(rateCourse([...days(0, 6, () => 80.1), ...days(7, 36, () => 80)], TODAY).weicht_ab, false);
});

test('Zu wenige oder alte Tage ergeben keinen Vergleich', () => {
  assert.equal(rateCourse([...days(0, 1, () => 70), ...usual], TODAY), null);
  assert.equal(rateCourse([...days(0, 6, () => 70), ...days(7, 15, () => 60)], TODAY), null);
  assert.equal(rateCourse(usual, TODAY), null);
});

test('Check-in: niedrige Angabe oder Kopf angetippt, nur aus den letzten 7 Tagen', () => {
  const c = (o) => rateCheckin({ day: day(1), energie: 3, stimmung: 4, schlaf: null, konzentration: 3, regionen: '', ...o }, TODAY);
  assert.equal(c({}).auffaellig, false);
  assert.equal(c({ schlaf: 2 }).auffaellig, true);
  assert.equal(c({ regionen: 'nacken,kopf' }).auffaellig, true);
  assert.equal(c({ day: day(7) }), null);
  assert.equal(c({ energie: null, stimmung: null, konzentration: null }), null);
});

test('Check-in am Knie färbt Knochen und Gelenke', () => {
  const c = (o) => rateBoneCheckin({ day: day(1), regionen: '', ...o }, TODAY);
  assert.deepEqual(c({ regionen: 'knie,kopf' }).regionen, ['Knie']);
  assert.equal(c({ regionen: 'kopf' }), null);
  assert.equal(c({ day: day(7), regionen: 'knie' }), null);
  const b = view([], {}, { day: day(0), regionen: 'knie' });
  assert.deepEqual([light(b, 'knochen'), b.systeme.find((s) => s.id === 'knochen').letzte_messung], ['gelb', TODAY]);
});

const lab = (parameter, value) => ({ measured_on: '2025-05-01', parameter, value, unit: 'x', ref_low: 1, ref_high: 10 });
const apple = [{ parameter: 'Ruhepuls', letzter_tag: TODAY }];
const view = (rows, points, checkin) => addCourse(buildBody(rows, apple), { points, checkin, today: TODAY });
const light = (b, id) => b.systeme.find((s) => s.id === id).ampel;

test('Farbe: Referenzbereich zuerst, eigener Verlauf macht höchstens gelb, ohne Daten grau', () => {
  const off = { Ruhepuls: [...days(0, 6, () => 66), ...usual] };
  const ok = { Ruhepuls: [...days(0, 6, () => 60), ...usual] };
  assert.equal(light(view([], ok), 'herz'), 'gruen');
  assert.equal(light(view([], off), 'herz'), 'gelb');
  assert.equal(light(view([lab('LDL', 5)], off), 'herz'), 'gelb');
  assert.equal(light(view([lab('LDL', 50)], ok), 'herz'), 'rot');
  assert.equal(light(view([], {}), 'herz'), 'grau');
  assert.equal(light(view([], {}), 'nerven'), 'grau');
  const b = view([], {}, { day: day(0), stimmung: 1 });
  assert.deepEqual([light(b, 'nerven'), b.systeme.find((s) => s.id === 'nerven').letzte_messung], ['gelb', TODAY]);
});

test('Gesamtstatus zählt alle Laborwerte und nennt Abweichungen', () => {
  const b = view([lab('LDL', 50), lab('ALT', 5), lab('Fantasiewert', 0)], { Ruhepuls: [...days(0, 6, () => 66), ...usual] });
  assert.deepEqual(summarize(b), { bewertet: 3, im_bereich: 1, ausserhalb: ['LDL', 'Fantasiewert'], letzte_messung: '2025-05-01', abweichend: ['Ruhepuls'] });
  assert.equal(summarize(view([], {})).bewertet, 0);
});
