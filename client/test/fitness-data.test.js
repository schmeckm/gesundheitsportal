import test from 'node:test';
import assert from 'node:assert/strict';
import { BETTER, DAILY, RARE, compare, stepTone, trendTone, weekSummary, weeks } from '../src/fitness-data.js';

// Alle Werte sind erfunden. Der 2. März 2026 ist ein Montag.
const from = (start, values) => values.map((value, i) => ({ day: new Date(Date.parse(start) + i * 86400000).toISOString().slice(0, 10), value })).filter((p) => p.value != null);

test('Vergleich mit dem eigenen Verlauf, gerechnet ab der letzten Messung', () => {
  const c = compare(from('2026-01-01', [...Array(30).fill(60), ...Array(7).fill(56)]), DAILY);
  assert.deepEqual(c, { to: '2026-02-06', now: 56, before: 60, count: [7, 30] });
  assert.equal(compare(from('2026-01-01', Array(16).fill(60)), DAILY), null, 'zu wenige Tage davor');
  assert.equal(compare([], DAILY), null);
  const vo2 = [['2025-12-01', 40], ['2025-12-20', 41], ['2026-01-10', 42], ['2026-03-01', 43]].map(([day, value]) => ({ day, value }));
  assert.deepEqual(compare(vo2, RARE), { to: '2026-03-01', now: 43, before: 41, count: [1, 3] });
});

test('Wochen von Montag bis Sonntag, die letzte ist angebrochen, bis ein späterer Apple-Wert vorliegt', () => {
  const points = from('2026-03-02', [30, null, 20, null, null, null, 10, 40]); // Mo, Mi, So, Mo
  const [a, b] = weeks(points, '2026-03-11');
  assert.deepEqual(a, { start: '2026-03-02', end: '2026-03-08', sum: 60, days: 3, open: false, until: null, since: null });
  assert.deepEqual([b.sum, b.open, b.until], [40, true, '2026-03-11']);
  assert.equal(weeks(points, '2026-03-15')[1].open, true, 'der Sonntag selbst kann beim Import noch laufen');
  assert.equal(weeks(points, '2026-03-16')[1].open, false);
  assert.deepEqual(weeks([], '2026-03-16'), []);
});

test('Woche ohne Angaben ist eine Lücke, keine Null. Beginn mitten in der Woche ist angebrochen', () => {
  const list = weeks([{ day: '2026-03-04', value: 25 }, { day: '2026-03-17', value: 30 }], '2026-03-30');
  assert.deepEqual(list.map((w) => [w.sum, w.open, w.since]), [[25, true, '2026-03-04'], [null, false, null], [30, false, null]]);
});

test('Zusammenfassung: angebrochene Wochen zählen weder als letzte Woche noch im Mittel', () => {
  const points = [0, 7, 14, 21, 28, 35].map((n, i) => from('2026-03-02', [...Array(n).fill(null), 100 + i * 10])[0]);
  const s = weekSummary(weeks(points, '2026-04-08'));
  assert.deepEqual([s.full.start, s.full.sum, s.before, s.current.sum], ['2026-03-30', 140, 115, 150]);
  assert.equal(weekSummary(weeks(points.slice(0, 3), '2026-04-08')).before, null);
  assert.deepEqual(weekSummary([]), { full: null, before: null, sums: [], current: null });
  const only = weekSummary(weeks(points.slice(0, 1), '2026-03-03'));
  assert.deepEqual([only.full, only.current.sum], [null, 100]);
});

test('Günstige Richtung ist grün, die andere rot', () => {
  assert.equal(stepTone(32, 33, BETTER['VO₂max']), 'good');
  assert.equal(stepTone(33, 32, BETTER['VO₂max']), 'bad');
  assert.equal(stepTone(66, 62, BETTER.Ruhepuls), 'good');
  assert.equal(stepTone(62, 66, BETTER.Ruhepuls), 'bad');
  assert.equal(trendTone(48.6, 52.7, BETTER.HRV), 'bad');
  assert.equal(trendTone(79, 165, BETTER.Trainingsminuten), 'bad');
  assert.equal(stepTone(60, 60, BETTER.HRV), null);
});
