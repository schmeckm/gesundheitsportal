import test from 'node:test';
import assert from 'node:assert/strict';
import { convert, parseUnit, unify } from '../src/units.js';
import { valueKey, portalName } from '../src/names.js';
import { compare, markDuplicates, adoptNames } from '../src/duplicates.js';
import { buildSeries } from '../src/trends.js';

test('Schreibweisen derselben Einheit', () => {
  const same = [['×10³/mcL', 'G/l', '10^9/L', 'Tsd/µl', '/nl'], ['×10⁶/mcL', 'T/l', '×10¹²/L', '/pl', 'Mio/µl'], ['mIU/L', 'mU/l', 'µIU/mL', 'mI.E./l'], ['mcg/L', 'ng/ml', 'µg/l'], ['mcmol/L', 'µmol/l', 'μmol/l'], ['mL/min/1.73 m²', 'ml/min/1.73m²']];
  for (const g of same) for (const u of g) assert.deepEqual(parseUnit(u), parseUnit(g[0]), u);
  assert.notDeepEqual(parseUnit('G/l'), parseUnit('g/l'));
  assert.equal(convert(0.47, 'L/L', '%', 'Hämatokrit'), 47);
  assert.equal(convert(0.15, 'mg/dL', 'mg/L', 'CRP'), 1.5);
});

test('Umrechnung Masse und Stoffmenge gegen veröffentlichte Faktoren', () => {
  // Labcorp, Mayo Clinic Laboratories und MSD Manual, abgerufen am 31.12.2026. Harnstoff aus der molaren Masse 60,06.
  const table = [
    ['Cholesterin', 'mg/dl', 'mmol/l', 0.02586], ['LDL', 'mg/dl', 'mmol/l', 0.02586], ['Triglyzeride', 'mg/dl', 'mmol/l', 0.0113], ['Kreatinin', 'mg/dl', 'µmol/l', 88.4],
    ['Glukose', 'mg/dl', 'mmol/l', 0.05551], ['Bilirubin', 'mg/dl', 'µmol/l', 17.104], ['Harnsäure', 'mg/dl', 'µmol/l', 59.5], ['Harnstoff', 'mg/dl', 'mmol/l', 0.1665],
    ['Eisen', 'µg/dl', 'µmol/l', 0.179], ['Calcium', 'mg/dl', 'mmol/l', 0.25], ['Magnesium', 'mg/dl', 'mmol/l', 0.411], ['fT4', 'ng/dl', 'pmol/l', 12.87], ['fT3', 'pg/ml', 'pmol/l', 1.54],
    ['Testosteron', 'ng/dl', 'nmol/l', 0.0347], ['Vitamin B12', 'pg/ml', 'pmol/l', 0.738], ['Vitamin D', 'ng/ml', 'nmol/l', 2.496], ['Folsäure', 'ng/ml', 'nmol/l', 2.266],
  ];
  for (const [p, a, b, f] of table) {
    assert.ok(Math.abs(convert(100, a, b, p) / 100 / f - 1) < 0.004, p);
    assert.ok(Math.abs(convert(convert(100, a, b, p), b, a, p) - 100) < 0.1, p);
  }
  assert.equal(convert(1, 'mg/dl', 'mmol/l', 'Unbekannt'), null);
  assert.equal(convert(1, '%', 'G/l', 'Lymphozyten'), null);
  assert.equal(convert(1, 'mg/dl', 'mmol/l', 'Harnstoff-Stickstoff (BUN)'), null);
});

test('Verlauf in der Einheit der neuesten Messung, Original bleibt sichtbar', () => {
  const row = (o) => ({ parameter: 'Cholesterin', value: 5, unit: 'mmol/l', ref_low: null, ref_high: 5.2, measured_on: '2020-01-01', ...o });
  const { series } = buildSeries([row(), row({ measured_on: '2021-01-01', value: 201, unit: 'mg/dL', ref_high: 200, ref_source: 'Quelle' })]);
  assert.equal(series.length, 1);
  assert.equal(series[0].unit, 'mg/dL');
  assert.deepEqual(series[0].points.map((p) => [p.value, p.original, p.out, p.ref_source]), [[193.3, '5 mmol/l', false, undefined], [201, undefined, true, 'Quelle']]);
  assert.deepEqual(unify([], 'x'), []);
});

test('Namen finden zusammen, ähnliche bleiben getrennt', () => {
  assert.equal(valueKey('GOT'), valueKey('Aspartat-Aminotransferase (AST)'));
  assert.equal(valueKey('GPT (ALAT)'), valueKey('Alanin-Aminotransferase (ALT)'));
  assert.equal(valueKey('freies T4'), valueKey('Freies Thyroxin (T4)'));
  assert.equal(valueKey('Freies Thyroxin (FT4)'), valueKey('fT4'));
  assert.notEqual(valueKey('Harnstoff'), valueKey('Blut-Harnstoff-Stickstoff'));
  assert.notEqual(valueKey('Glukose im Urin'), valueKey('Glukose'));
  assert.notEqual(valueKey('Erythrozytenverteilungsbreite (EVB)'), valueKey('Erythrozytenverteilungsbreite (EVB-SD)'));
  assert.deepEqual(['Neutrophiler %', 'Glukose, qualitativer Urin', 'pH-Wert, Urin', 'Neuer Wert'].map(portalName), ['Neutrophile %', 'Glukose im Urin', 'pH im Urin', 'Neuer Wert']);
});

test('Regel für denselben Tag: gleich, anders, neu', () => {
  const r = (parameter, value, unit, o) => ({ measured_on: '2020-01-01', parameter, value, value_text: null, unit, ...o });
  assert.equal(compare(r('GOT', 22, 'U/l'), r('AST', 22, 'IU/L')), 'gleich');
  assert.equal(compare(r('Kreatinin', 0.87, 'mg/dl'), r('Serumkreatinin', 77, 'mcmol/L')), 'gleich');
  assert.equal(compare(r('Kreatinin', 0.9, 'mg/dl'), r('Kreatinin', 0.8, 'mg/dl')), 'anders');
  assert.equal(compare(r('Hb', 15.9, 'g/dl'), r('Hb', 16, 'g/dl')), 'anders'); // ohne Umrechnung keine Toleranz
  assert.equal(compare(r('Lymphozyten', 30, '%'), r('Lymphozyten', 2.1, 'G/l')), null);
  assert.equal(compare(r('TSH', 2, 'mU/l'), r('TSH', 2, 'mU/l', { measured_on: '2020-01-02' })), null);
  assert.equal(compare(r('CRP', null, 'mg/l', { value_text: '< 5' }), r('CRP', 5, 'mg/L')), 'gleich');
  assert.equal(compare(r('Nitrit im Urin', null, '', { value_text: 'negativ' }), r('Nitrit im Urin', null, '', { value_text: 'Negative' })), 'gleich');

  const v = (parameter, value, unit, o) => ({ parameter, value, unit, measured_on: '2020-01-01', removed: false, ...o });
  const draft = { values: [v('AST', '22', 'U/l'), v('TSH', '3', 'mU/l'), v('LDL', '2', 'mmol/l'), v('LDL', '2', 'mmol/l'), v('AST', '22', 'U/l', { keep: true })] };
  const marked = markDuplicates(draft, [r('GOT', 22, 'U/l'), r('TSH', 2, 'mU/l')]).values;
  assert.deepEqual(marked.map((x) => [x.known, x.removed, x.others]), [[true, true, []], [false, false, ['2 mU/l']], [false, false, []], [true, true, []], [true, false, []]]);
  // Nicht mehr doppelt: automatisch wieder aufgenommen. Von Hand gestrichen: bleibt gestrichen.
  assert.deepEqual(markDuplicates({ values: [marked[0], v('CRP', '1', 'mg/l', { removed: true })] }, []).values.map((x) => x.removed), [false, true]);

  const adopted = adoptNames(draft, [r('GOT', 5, 'U/l')]).values;
  assert.deepEqual([adopted[0].parameter, adopted[0].hint, adopted[1].parameter], ['GOT', 'Im Befund: AST', 'TSH']);
});
