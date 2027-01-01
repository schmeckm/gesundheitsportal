import test from 'node:test';
import assert from 'node:assert/strict';
import { bands, groupSeries, headline, status, toMs, visiblePoints } from '../src/overview.js';

// Alle Werte sind erfunden.
const days = (n, from = '2020-01-01') => Array.from({ length: n }, (_, i) => ({ day: new Date(toMs(from) + i * 86400000).toISOString().slice(0, 10), value: i }));

test('Tageswerte werden je nach Menge zu Wochen- oder Monatsmitteln, Messungen bleiben einzeln', () => {
  const s = (n, daily = true) => ({ daily, points: days(n) });
  assert.equal(visiblePoints(s(92), -Infinity).step, 'day');
  assert.equal(visiblePoints(s(300), -Infinity).step, 'week');
  const m = visiblePoints(s(800), -Infinity);
  assert.equal(m.step, 'month');
  assert.deepEqual(m.points[0], { day: '2020-01-01', value: 15 });
  assert.equal(visiblePoints(s(800, false), -Infinity).points.length, 800);
});

test('Am linken Rand steht keine angebrochene Woche', () => {
  const from = toMs('2020-01-08'); // Mittwoch
  const { step, points } = visiblePoints({ daily: true, points: days(200) }, from);
  assert.equal(step, 'week');
  assert.deepEqual(points[0], { day: '2020-01-13', value: 15 });
});

test('Kopfwert: letzte Messung, bei Tageswerten Mittel des letzten Monats', () => {
  assert.equal(headline({ points: days(3) }).value, 2);
  assert.deepEqual(headline({ daily: true, points: days(33) }), { day: '2020-02-01', value: 31.5, mean: true });
});

test('Ampelpunkt nur mit bekanntem Referenzbereich', () => {
  assert.equal(status({ value: 5, ref_low: null, ref_high: null, out: false }), null);
  assert.equal(status({ value: 5, ref_low: null, ref_high: 6, out: false }), 'in');
  assert.equal(status({ value: 7, ref_low: null, ref_high: 6, out: true }), 'out');
});

test('Band gilt je Befund bis zur Mitte zum nächsten Messpunkt', () => {
  const [a, b] = days(2);
  const out = bands([{ ...a, ref_low: 1, ref_high: 2 }, { ...b, ref_low: null, ref_high: null }], (ms) => (ms - toMs(a.day)) / 86400000, (v) => -v, { left: -5, right: 9, top: -9, bottom: 9 });
  assert.equal(out.length, 1);
  assert.deepEqual([out[0].left, out[0].right, out[0].top, out[0].bottom], [-5, 0.5, -2, -1]);
});

test('Gruppen: Favoriten stehen nur oben, Suche ignoriert Gross- und Kleinschreibung', () => {
  const list = [
    { parameter: 'TSH', gruppe: 'Hormone' }, { parameter: 'Ferritin', gruppe: 'Blut' }, { parameter: 'Vitamin D', gruppe: 'Vitamine und Mineralstoffe' },
    { parameter: 'Fantasiewert', gruppe: 'Weitere Biomarker' }, { parameter: 'Schritte', daily: true }, { parameter: 'Blutdruck systolisch' },
  ];
  const names = (g) => g.map((x) => [x.title, x.items.map((s) => s.parameter)]);
  assert.deepEqual(names(groupSeries(list, ['TSH'])), [
    ['Favoriten', ['TSH']], ['Vitalzeichen und Aktivität', ['Schritte', 'Blutdruck systolisch']],
    ['Blut', ['Ferritin']], ['Vitamine und Mineralstoffe', ['Vitamin D']], ['Weitere Biomarker', ['Fantasiewert']],
  ]);
  assert.deepEqual(names(groupSeries(list, [], 'ferr')), [['Blut', ['Ferritin']]]);
});

test('Auswahl: Vitalwerte, Laborwerte, Ernährung und Favoriten', () => {
  const list = [{ parameter: 'TSH', gruppe: 'Hormone' }, { parameter: 'Schritte', daily: true }, { parameter: 'Fett (Ernährung)', daily: true }];
  const names = (filter) => groupSeries(list, ['TSH'], '', filter).flatMap((g) => g.items.map((s) => s.parameter));
  assert.deepEqual(names('alle'), ['TSH', 'Schritte', 'Fett (Ernährung)']);
  assert.deepEqual(['favoriten', 'vital', 'labor', 'ernaehrung'].map(names), [['TSH'], ['Schritte'], ['TSH'], ['Fett (Ernährung)']]);
});
