import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSeries, buildEvents } from '../src/trends.js';

// Alle Werte sind erfunden.
const row = (o) => ({ parameter: 'TSH', unit: 'mU/l', value: 2, value_text: null, ref_low: 0.4, ref_high: 4, lab: 'A', measured_on: '2024-01-10', ...o });

test('Referenzbereich bleibt pro Befund erhalten und Punkte sind nach Datum sortiert', () => {
  const { series } = buildSeries([
    row({ measured_on: '2025-03-01', value: 4.1, ref_low: 0.3, ref_high: 4.2, lab: 'B' }),
    row({ measured_on: '2024-01-10', value: 4.1 }),
  ]);
  assert.equal(series.length, 1);
  assert.deepEqual(series[0].points.map((p) => [p.day, p.ref_high, p.out]), [['2024-01-10', 4, true], ['2025-03-01', 4.2, false]]);
});

test('Einheiten werden nicht gemischt', () => {
  const { series } = buildSeries([row({ parameter: 'fT4', unit: 'pmol/l' }), row({ parameter: 'fT4', unit: 'ng/ml' }), row({ parameter: 'Lymphozyten', unit: '%' }), row({ parameter: 'Lymphozyten', unit: 'G/l' })]);
  assert.deepEqual(series.map((s) => [s.parameter, s.unit]), [['fT4', 'ng/ml'], ['Lymphozyten', '%'], ['Lymphozyten', 'G/l']]);
});

test('Werte ohne gültiges Datum und ohne Zahl werden getrennt gemeldet', () => {
  const r = buildSeries([row({ measured_on: 'unbekannt' }), row({ measured_on: '2024-02-31' }), row({ value: null, value_text: 'negativ' })]);
  assert.equal(r.series.length, 0);
  assert.equal(r.undated.length, 2);
  assert.equal(r.textual[0].text, 'negativ');
});

test('Einseitige und fehlende Referenzbereiche', () => {
  const { series } = buildSeries([row({ ref_low: null, ref_high: 5, value: 6 }), row({ measured_on: '2024-05-01', ref_low: null, ref_high: null, value: 99 })]);
  assert.deepEqual(series[0].points.map((p) => p.out), [true, false]);
});

test('Ereignisse: neu, Dosisänderung, neue Einnahmezeit, aber keine Wiederholungen', () => {
  const i = (taken_at, dose, slot = 'morgens') => ({ medication: 'Testpräparat', taken_at, dose, slot });
  const ev = buildEvents([
    i('2024-03-01T06:00:00Z', '75 µg'), i('2024-02-01T06:00:00Z', '50 µg'), i('2024-02-02T06:00:00Z', '50µg'),
    i('2024-02-03T06:00:00Z', ''), i('2024-04-01T20:00:00Z', '25 µg', 'abends'), i('2024-04-02T06:00:00Z', '75 µg'),
  ]);
  assert.deepEqual(ev, [
    { day: '2024-02-01', text: 'Testpräparat neu, 50 µg' },
    { day: '2024-03-01', text: 'Testpräparat: 50 µg auf 75 µg' },
    { day: '2024-04-01', text: 'Testpräparat neu abends, 25 µg' },
  ]);
});
