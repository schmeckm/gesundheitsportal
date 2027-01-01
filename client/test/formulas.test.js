import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { FORMULAS } from '../src/formulas.js';
import { FORMULA, MARKERS } from '../../src/phenoage.js';
import { EDGE, INDEX_RANGE, tshIndex } from '../../src/thyroid.js';
import { DAILY } from '../../src/before-after.js';

const SRC = new URL('../src/', import.meta.url);
const used = new Set(fs.readdirSync(SRC).filter((f) => f.endsWith('.jsx')).flatMap((f) => [...fs.readFileSync(new URL(f, SRC), 'utf8').matchAll(/<Formel id="([\w-]+)"/g)].map((m) => m[1])));

test('Jede Formel ist vollständig und wird irgendwo neben einem Wert gezeigt', () => {
  for (const [id, f] of Object.entries(FORMULAS)) {
    for (const k of ['title', 'group', 'formula', 'text']) assert.ok(f[k], `${id}: ${k} fehlt`);
    assert.ok(f.source === null || (f.source.name && /^https:\/\//.test(f.source.url)), `${id}: source`);
  }
  assert.deepEqual([...used].sort(), Object.keys(FORMULAS).sort());
});

test('Die Zahlen in den Texten sind die, mit denen gerechnet wird', () => {
  assert.equal(tshIndex(1, 1000), 134.5);
  assert.ok(FORMULAS['jostel-index'].text.includes(`${INDEX_RANGE.low} bis ${INDEX_RANGE.high}`));
  const [sleep, weight] = DAILY.map((d) => d.min);
  assert.ok(FORMULAS['vergleich-tageswerte'].limits.includes(`${sleep} Nächte mit Schlaf oder ${weight} Tage mit Gewicht`));
  assert.ok(FORMULAS.bewertung.formula.includes(`unter ${EDGE} % oder über ${100 - EDGE} %`));
  const { formula } = FORMULAS.phenoage;
  for (const n of Object.values(FORMULA)) assert.ok(formula.includes(String(Math.abs(n))), String(n));
  for (const m of MARKERS) {
    assert.ok(formula.includes(`${m.weight < 0 ? '−' : '+'} ${Math.abs(m.weight)} × ${m.log ? `ln(${m.name})` : m.name}`), m.name);
    assert.ok(FORMULAS.phenoage.text.includes(m.unit), m.unit);
  }
});
