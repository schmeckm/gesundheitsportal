import test from 'node:test';
import assert from 'node:assert/strict';
import { ageOn, averageBefore, bandPlace, energyTarget, guidePlan, mifflin, neighbours, plateOf, proteinGrams, ratioOk, shareSum, weightChoices } from '../src/nutrition-day.js';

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

test('Richtwerte: Mifflin mit Profil, sonst Gewichts-Faustformel, Bandbreiten und Soll 100 %', () => {
  assert.equal(ageOn('1990-06-15', '2027-01-01'), 36);
  assert.equal(ageOn('1990-01-01', '2027-01-01'), 37);
  assert.equal(mifflin({ kg: 80, cm: 180, age: 36, sex: 'männlich' }), 1750);
  assert.equal(mifflin({ kg: 70, cm: 165, age: 40, sex: 'weiblich' }), 1370.25);
  assert.equal(mifflin({ kg: 80, cm: 180, age: 36, sex: 'divers' }), null);
  const full = energyTarget({ kg: 80, cm: 180, age: 36, sex: 'männlich', activity: 'moderat', goal: 'halten' });
  assert.equal(full.method, 'mifflin');
  assert.equal(full.bmr, 1750);
  assert.equal(full.target, 2713);
  assert.deepEqual([full.low, full.high], [2613, 2813]);
  const lose = energyTarget({ kg: 80, cm: 180, age: 36, sex: 'männlich', activity: 'moderat', goal: 'abnehmen' });
  assert.equal(lose.target, 2313);
  const fallback = energyTarget({ kg: 80, activity: 'wenig', goal: 'halten' });
  assert.equal(fallback.method, 'gewicht');
  assert.equal(fallback.target, 2000);
  assert.deepEqual([fallback.low, fallback.high], [1900, 2100]);
  const plan = guidePlan({ kg: 80, activity: 'wenig', goal: 'halten', proteinFactor: 1.4 });
  assert.equal(plan.fallback, true);
  assert.deepEqual(plan.bands['Eiweiss (Ernährung)'], { low: 112, high: 128 });
  assert.deepEqual(plan.bands['Fett (Ernährung)'], { low: 64, high: 80 });
  assert.deepEqual(plan.bands['Kohlenhydrate (Ernährung)'], { low: 154, high: 255 });
  assert.equal(Object.values(plan.share).reduce((a, b) => a + b, 0), 100);
  assert.equal(guidePlan({ kg: 80, activity: 'wenig', goal: 'halten' }), null);
  assert.equal(shareSum({ 'Eiweiss (Ernährung)': { share: '25' }, 'Fett (Ernährung)': { share: '33' }, 'Kohlenhydrate (Ernährung)': { share: '42' } }), 100);
  assert.equal(shareSum({ 'Eiweiss (Ernährung)': { share: '' }, 'Fett (Ernährung)': { share: '33' }, 'Kohlenhydrate (Ernährung)': { share: '42' } }), null);
});
