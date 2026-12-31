import test from 'node:test';
import assert from 'node:assert/strict';
import { averageBefore, neighbours } from '../src/nutrition-day.js';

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
