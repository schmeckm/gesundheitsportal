import test from 'node:test';
import assert from 'node:assert/strict';
import { forSummary, uniqueMeasurements } from '../src/summary.js';
import { buildSeries } from '../src/trends.js';
import { portalName, valueKey } from '../src/names.js';

// Alle Angaben sind erfunden
const row = (o) => ({ measured_on: '2020-01-01', parameter: 'Testwert', value: 5, value_text: null, unit: 'mg/l', ref_low: 1, ref_high: 4, ...o });

test('Gleiche Laborwerte finden unter einem Namen zusammen', () => {
  assert.equal(portalName('Freies Thyroxin (FT4)'), 'fT4');
  assert.equal(portalName('Fr. Trijodthyronin (FT3)'), 'fT3');
  assert.equal(portalName('Mikrosomale AK (TPO-AK)'), 'TPO-Antikörper');
  assert.equal(portalName('Lutein. Hormon'), 'LH');
  assert.equal(portalName('Segmentkernige Neutrophile %'), 'Neutrophile %');
  assert.equal(valueKey('HbA1c nach IFCC') === valueKey('HbA1c'), false);
  assert.equal(portalName('Glukose im Urin'), 'Glukose im Urin');
});

test('Dieselbe Messung zählt in der Zusammenfassung einmal', () => {
  const rows = uniqueMeasurements(forSummary([
    row({ parameter: 'Cholesterin gesamt', value: 5.2, unit: 'mmol/l', ref_high: 5.2 }),
    row({ parameter: 'Cholesterin', value: 201, unit: 'mg/dL', ref_high: 200 }),
    row({ parameter: 'Cholesterin gesamt', value: 5.2, unit: 'mmol/l', measured_on: '2020-06-01', ref_high: 5.2 }),
    row({ parameter: 'Basophile', value: 0.03, unit: 'G/l', ref_low: 0.01, ref_high: 0.08 }),
    row({ parameter: 'Basophile %', value: 0.4, unit: '%', ref_low: 0.5, ref_high: 1 }),
  ]));
  assert.equal(rows.length, 4);
  const { series } = buildSeries(rows);
  assert.deepEqual(series.map((s) => [s.parameter, s.unit, s.points.length]), [
    ['Basophile', 'G/l', 1],
    ['Basophile %', '%', 1],
    ['Cholesterin', 'mmol/l', 2],
  ]);
  assert.equal(series.find((s) => s.parameter === 'Cholesterin').points[0].out, true);
});
