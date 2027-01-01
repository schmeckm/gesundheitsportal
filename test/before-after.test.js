import test from 'node:test';
import assert from 'node:assert/strict';
import { beforeAfter, readChoice } from '../src/before-after.js';

// Alle Werte sind erfunden
const day = (i) => new Date(Date.UTC(2024, 5, 1) + i * 86400000).toISOString().slice(0, 10); // 0 = gewählter Tag
const daily = (parameter, unit, from, to, f) => Array.from({ length: to - from + 1 }, (_, i) => ({ day: day(from + i), parameter, unit, value: f(from + i) }));
const lab = (i, parameter, value, unit = 'mg/l', more = {}) => ({ measured_on: day(i), parameter, value, value_text: null, unit, ...more });
const run = (data, opts = {}) => beforeAfter({ daily: [], labs: [], ...data }, { day: day(0), span: 30, today: day(200), ...opts });

test('Tageswerte: Durchschnitt, Unterschied und Tage je Seite, der gewählte Tag und alles ausserhalb zählen nicht', () => {
  const r = run({ daily: [
    ...daily('Schlaf', 'h', -40, -31, () => 1), ...daily('Schlaf', 'h', -30, -1, (i) => (i % 2 ? 6 : 7)),
    ...daily('Schlaf', 'h', 0, 0, () => 24), ...daily('Schlaf', 'min', 1, 30, () => 450), ...daily('Schlaf', 'h', 31, 40, () => 1),
  ] });
  const [sleep] = r.daily.values;
  assert.deepEqual([sleep.before, sleep.after, sleep.diff, sleep.missing], [{ days: 30, mean: 6.5 }, { days: 30, mean: 7.5 }, 1, []]);
  assert.equal(sleep.spread, 0.4);
  assert.deepEqual([r.daily.before, r.daily.after], [[day(-30), day(-1)], [day(1), day(30)]]);
});

test('Gewicht: mehrere Werte am Tag zählen als ein Tag, Pfund wird umgerechnet', () => {
  const r = run({ daily: [...daily('Gewicht', 'kg', -3, -1, () => 80), { day: day(-1), parameter: 'Gewicht', unit: 'kg', value: 86 }, ...daily('Gewicht', 'lb', 1, 3, () => 176.37)] });
  const w = r.daily.values[1];
  assert.deepEqual([w.before, w.after, w.diff], [{ days: 3, mean: 81 }, { days: 3, mean: 80 }, -1]);
});

test('zu wenige Tage: kein Unterschied, sondern was fehlt', () => {
  const [sleep, weight] = run({ daily: [...daily('Schlaf', 'h', -30, -1, () => 7), ...daily('Schlaf', 'h', 1, 6, () => 8)] }).daily.values;
  assert.equal(sleep.diff, null);
  assert.equal(sleep.after.mean, null);
  assert.deepEqual(sleep.missing, ['Danach 6 Tage mit Daten, nötig sind 7.']);
  assert.deepEqual(weight.missing, ['Davor 0 Tage mit Daten, nötig sind 3.', 'Danach 0 Tage mit Daten, nötig sind 3.']);
});

test('läuft der Zeitraum noch, sind beide Seiten der Tageswerte gleich kurz', () => {
  const r = run({}, { span: 90, today: day(20) });
  assert.equal(r.daily.days, 20);
  assert.deepEqual([r.daily.before, r.daily.after], [[day(-20), day(-1)], [day(1), day(20)]]);
  assert.deepEqual([r.labs.days, r.labs.running, r.labs.before, r.labs.after], [90, true, [day(-89), day(0)], [day(1), day(90)]]);
});

test('Labor: letzte Messung je Seite mit Datum, am gewählten Tag gilt als davor, Einheiten werden angeglichen', () => {
  const r = run({ labs: [
    lab(-20, 'CRP', 9), lab(0, 'CRP', 3.1), lab(10, 'CRP', 5), lab(30, 'CRP', 1.2), lab(31, 'CRP', 99),
    lab(-5, 'Glukose', 90.08, 'mg/dl'), lab(5, 'Glukose', 5.5, 'mmol/l'),
  ] });
  const [crp, glucose] = r.labs.values;
  assert.deepEqual([crp.before.used[0].day, crp.before.used[0].value, crp.after.used[0].day, crp.after.used[0].value, crp.diff], [day(0), 3.1, day(30), 1.2, -1.9]);
  assert.deepEqual([crp.before.more.map((p) => p.day), crp.after.more.map((p) => p.day)], [[day(-20)], [day(10)]]);
  assert.deepEqual([glucose.unit, glucose.before.used[0].value, glucose.before.used[0].original, glucose.diff], ['mmol/l', 5, '90.08 mg/dl', 0.5]);
});

test('Labor ohne Unterschied: eine Seite fehlt, ungenau, Text oder widersprüchlich', () => {
  const r = run({ labs: [
    lab(-5, 'A', 1), lab(5, 'B', 1), lab(-50, 'C', 1),
    lab(-5, 'D', 0.6, 'mg/l', { value_text: '< 0,6' }), lab(5, 'D', 2),
    lab(-5, 'E', null, '', { value_text: 'negativ' }), lab(5, 'E', null, '', { value_text: 'negativ' }),
    lab(-5, 'F', 1), lab(5, 'F', 2), lab(5, 'F', 3), lab(-5, 'G', 1), lab(5, 'G', 2), lab(5, 'G', 2),
  ] });
  assert.deepEqual(r.labs.one_sided.map((l) => [l.parameter, l.missing]), [['A', 'Danach fehlt eine Messung.'], ['B', 'Davor fehlt eine Messung.']]);
  assert.equal(r.labs.outside, 1);
  assert.deepEqual(r.labs.values.map((l) => [l.parameter, l.diff]), [['D', null], ['E', null], ['F', null], ['G', 1]]);
  assert.match(r.labs.values[0].missing, /Kein genauer Zahlenwert/);
  assert.match(r.labs.values[2].missing, /Mehrere verschiedene/);
});

test('Auswahl: nur ein vergangener Tag und ein angebotener Zeitraum', () => {
  const today = '2024-06-01';
  assert.deepEqual(readChoice({ day: '2024-05-31', days: '90' }, today), { day: '2024-05-31', span: 90 });
  for (const q of [{}, { day: '2024-02-30', days: '90' }, { day: today, days: '90' }, { day: '2024-05-01', days: '91' }, { day: ['x'], days: '90' }]) assert.ok(readChoice(q, today).error);
});
