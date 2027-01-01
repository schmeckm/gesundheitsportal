import test from 'node:test';
import assert from 'node:assert/strict';
import { averageBefore, bandPlace, neighbours, plateOf, proteinGrams, ratioOk, weightChoices } from '../src/nutrition-day.js';

// Alle Werte sind erfunden.
const at = (d, v) => ({ day: `2026-03-${String(d).padStart(2, '0')}`, values: v == null ? {} : { A: v } });

test('Durchschnitt: 30 Kalendertage davor, ohne den Tag selbst, erst ab 7 Tagen', () => {
  const days = [{ day: '2026-02-27', values: { A: 9999 } }, ...[1, 2, 3, 4, 5, 6].map((d) => at(d, 100)), at(7), at(10, 170), at(30, 5000)];
  assert.equal(averageBefore(days, '2026-03-30', 'A'), 110);
  assert.equal(averageBefore(days, '2026-03-06', 'A'), null);
  assert.equal(averageBefore(days, '2026-03-30', 'B'), null);
});

test('Vor und zurück überspringt Tage ohne Einträge', () => {
  const days = [at(1, 1), at(5, 1), at(9, 1)];
  assert.deepEqual(neighbours(days, '2026-03-05'), { prev: '2026-03-01', next: '2026-03-09' });
  assert.deepEqual(neighbours(days, '2026-03-07'), { prev: '2026-03-05', next: '2026-03-09' });
  assert.deepEqual(neighbours(days, '2026-03-01'), { prev: null, next: '2026-03-05' });
});

test('Teller: Anteile aus Gramm, fehlender Wert ergibt keinen Teller', () => {
  const plate = plateOf({ 'Eiweiss (Ernährung)': 100, 'Kohlenhydrate (Ernährung)': 200, 'Fett (Ernährung)': 50 });
  assert.deepEqual(plate.share, { 'Eiweiss (Ernährung)': 25, 'Kohlenhydrate (Ernährung)': 48, 'Fett (Ernährung)': 27 });
  assert.equal(plate.kcal, 1650);
  assert.equal(plateOf({ 'Eiweiss (Ernährung)': 100, 'Fett (Ernährung)': 50 }), null);
  assert.equal(ratioOk(plate.share, { 'Eiweiss (Ernährung)': 25, 'Kohlenhydrate (Ernährung)': 45, 'Fett (Ernährung)': 30 }), true);
  assert.equal(ratioOk(plate.share, { 'Eiweiss (Ernährung)': 40, 'Kohlenhydrate (Ernährung)': 30, 'Fett (Ernährung)': 30 }), false);
  assert.equal(bandPlace(90, 80, 140), 'in');
  assert.equal(bandPlace(70, 80, 140), 'under');
  assert.equal(bandPlace(150, 80, 140), 'over');
});

test('Eiweiss aus Gewicht und gewähltem Faktor', () => {
  assert.equal(proteinGrams(80, 1.6), 128);
  assert.equal(proteinGrams(75.5, 0.8), 60);
  assert.equal(proteinGrams(0, 1.6), null);
  assert.deepEqual(weightChoices({ weight: { value: 80 }, goal: { start_value: 82, target: 75 } }).map((c) => [c.id, c.kg]), [['aktuell', 80], ['start', 82], ['ziel', 75]]);
  assert.deepEqual(weightChoices({}).map((c) => c.id), []);
});
