import test from 'node:test';
import assert from 'node:assert/strict';
import { attachReports, buildBody, findOrgan, findReportSystem, groupedLabs, labGroup, light, SYSTEMS, withLabGroups } from '../src/organs.js';

// Alle Werte sind erfunden.
const row = (parameter, value, o = {}) => ({ measured_on: '2025-05-01', parameter, value, value_text: null, unit: 'x', ref_low: 1, ref_high: 10, ...o });
const sys = (rows, id, apple) => buildBody(rows, apple).systeme.find((s) => s.id === id);

test('Werte ohne Referenzbereich oder ohne Zahl zählen nie als im Bereich', () => {
  const s = sys([
    row('ALT', 5), row('AST', 20), row('GGT', 5, { ref_low: null, ref_high: null }),
    row('Albumin', null, { value_text: 'negativ' }),
  ], 'leber');
  assert.deepEqual([s.im_bereich, s.bewertet, s.ampel, s.werte.length], [1, 2, 'gelb', 4]);
  assert.equal(s.werte[0].bewertung, 'darüber'); // Auffälliges zuerst
  const only = sys([row('ALT', 5, { ref_low: null, ref_high: null })], 'leber');
  assert.deepEqual([only.bewertet, only.ampel], [0, 'grau']);
});

test('Systeme ohne Messwerte bleiben grau und ohne Datum', () => {
  const s = sys([row('ALT', 5)], 'atmung');
  assert.deepEqual([s.ampel, s.bewertet, s.letzte_messung], ['grau', 0, null]);
});

test('Nur die letzte Messung zählt, auch bei anderer Schreibweise', () => {
  const s = sys([row('GPT (ALT)', 5, { measured_on: '2025-06-01' }), row('ALT', 50, { measured_on: '2024-01-01' })], 'leber');
  assert.deepEqual([s.im_bereich, s.bewertet, s.letzte_messung], [1, 1, '2025-06-01']);
});

test('Gleicher Messtag: Doppeltes zählt einmal, Verschiedenes bleibt sichtbar', () => {
  const s = sys([
    row('ALT', 5), row('GPT', 5), row('AST', 5, { ref_low: null, ref_high: null }), row('AST', 5),
    row('GGT', 5, { unit: 'U/l' }), row('GGT', 0.5, { unit: 'µkat/l' }),
  ], 'leber');
  assert.deepEqual([s.im_bereich, s.bewertet], [3, 4]);
});

test('Einseitige Referenzbereiche', () => {
  const s = sys([row('eGFR', 95, { ref_low: 60, ref_high: null }), row('Kreatinin', 12, { ref_low: null })], 'niere');
  assert.deepEqual(s.werte.map((w) => w.bewertung), ['darüber', 'im Bereich']);
});

test('Ampelgrenzen', () => {
  assert.deepEqual([[0, 0], [3, 3], [5, 6], [1, 2], [1, 3], [0, 1]].map(([a, b]) => light(a, b)), ['grau', 'gruen', 'gelb', 'gelb', 'rot', 'rot']);
});

test('Zuordnung: Schreibweisen ja, anderes Material und Widersprüche nein', () => {
  const id = (n) => findOrgan(n)?.system ?? null;
  assert.equal(id('Gamma-GT'), 'leber');
  assert.equal(id('Glukose (nüchtern)'), 'stoffwechsel');
  assert.equal(id('Harnstoff'), 'niere');
  assert.equal(id('Harnsäure'), 'niere');
  assert.equal(id('Glukose im Urin'), 'niere');
  assert.equal(id('Leukozyten Harn'), 'niere');
  assert.notEqual(findOrgan('Glukose (Urin)').key, findOrgan('Glukose').key);
  assert.equal(id('Leukozyten (Liquor)'), null);
  assert.equal(id('ALT (AST)'), null);
  assert.equal(id('Fantasiewert'), null);
  assert.equal(id('T-Score'), 'knochen');
  assert.equal(id('Knochendichte'), 'knochen');
  assert.equal(id('Calcium'), 'vitamine');
});

test('Laborgruppen folgen den Organsystemen, unbekannte Namen bleiben Weitere Biomarker', () => {
  assert.equal(labGroup('TSH'), 'Hormone');
  assert.equal(labGroup('Freies Thyroxin (T4)'), 'Hormone');
  assert.equal(labGroup('Vitamin D'), 'Vitamine und Mineralstoffe');
  assert.equal(labGroup('Ferritin'), 'Blut');
  assert.equal(labGroup('ALT'), 'Leber');
  assert.equal(labGroup('Fantasiewert'), 'Weitere Biomarker');
  const grouped = withLabGroups([{ parameter: 'Fantasiewert' }, { parameter: 'Vitamin D' }, { parameter: 'TSH' }, { parameter: 'Ferritin' }]);
  assert.deepEqual(grouped.map((s) => [s.gruppe, s.parameter]), [
    ['Hormone', 'TSH'], ['Blut', 'Ferritin'], ['Vitamine und Mineralstoffe', 'Vitamin D'], ['Weitere Biomarker', 'Fantasiewert'],
  ]);
  assert.deepEqual(groupedLabs(grouped).map((g) => [g.title, g.items.map((s) => s.parameter)]), [
    ['Hormone', ['TSH']], ['Blut', ['Ferritin']], ['Vitamine und Mineralstoffe', ['Vitamin D']], ['Weitere Biomarker', ['Fantasiewert']],
  ]);
});

test('Kein Name ist zwei Werten zugeordnet', () => {
  const norm = (s) => s.toLowerCase().replace(/[^a-z0-9äöüßγ]/g, '');
  const seen = new Map();
  for (const s of SYSTEMS) for (const names of s.werte) for (const n of names) {
    assert.ok(!seen.has(norm(n)) || seen.get(norm(n)) === names, `${n} doppelt`);
    seen.set(norm(n), names);
  }
});

test('Unbekannte Werte und Werte ohne Datum werden gemeldet, Apple-Werte färben nichts', () => {
  const apple = [{ parameter: 'Ruhepuls', letzter_tag: '2025-06-02' }, { parameter: 'Schlaf', letzter_tag: '2025-06-02' }];
  const b = buildBody([row('Fantasiewert', 3), row('ALT', 5, { measured_on: 'unbekannt' })], apple);
  assert.deepEqual([b.ohne_zuordnung.length, b.ohne_datum, b.apple.length], [1, 1, 0]);
  const herz = b.systeme.find((s) => s.id === 'herz');
  assert.deepEqual([herz.ampel, herz.bewertet, herz.apple.length, herz.letzte_messung], ['grau', 0, 1, '2025-06-02']);
  // Ein alter Befund wirkt durch tägliche Apple-Werte nicht frischer
  assert.equal(sys([row('LDL', 5)], 'herz', apple).letzte_messung, '2025-05-01');
});

test('Arztbrief und Historie erscheinen beim Organsystem, ohne neue Diagnose', () => {
  assert.equal(findReportSystem('Arthrose im Knie'), 'knochen');
  assert.equal(findReportSystem('Hashimoto-Thyreoiditis'), 'hormone');
  assert.equal(findReportSystem('Unklare Angabe'), null);
  const body = attachReports(buildBody([]), {
    history: [{ kind: 'diagnose', name: 'Arthrose im Knie', status: 'bestaetigt', begin_on: '2020', source_label: 'Arztbrief', source_day: '2020-03-01' }],
    findings: [{ text: 'Arthrose im Knie', doc_date: '2020-03-01', doc_type: 'Arztbrief', provider: 'Praxis Muster' }, { text: 'Hinweis ohne Zuordnung', doc_date: '2021-01-01', doc_type: 'Arztbrief' }],
  });
  const knochen = body.systeme.find((s) => s.id === 'knochen');
  assert.deepEqual([knochen.ampel, knochen.berichte.map((b) => b.name), knochen.letzte_messung], ['gelb', ['Arthrose im Knie'], '2020-03-01']);
  assert.deepEqual(body.ohne_zuordnung_berichte.map((b) => b.name), ['Hinweis ohne Zuordnung']);
  const alt = attachReports(buildBody([]), { history: [{ kind: 'diagnose', name: 'Frühere Fraktur', status: 'frueher', source_day: '2018-01-01' }] });
  assert.equal(alt.systeme.find((s) => s.id === 'knochen').ampel, 'grau');
});
