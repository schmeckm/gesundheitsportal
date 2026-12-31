import test from 'node:test';
import assert from 'node:assert/strict';
import { headline } from '../src/status-text.js';

const g = (o) => ({ bewertet: 0, im_bereich: 0, ausserhalb: [], abweichend: [], letzte_messung: '2025-05-01', ...o });

test('Gesamtstatus: auffällig, unauffällig und ohne Werte', () => {
  const out = headline(g({ bewertet: 3, im_bereich: 1, ausserhalb: ['A', 'B'], abweichend: ['Ruhepuls'] }));
  assert.equal(out.title, 'Auffälligkeiten, bitte mit Ärztin oder Arzt besprechen');
  assert.deepEqual(out.details, ['2 von 3 Laborwerten liegen ausserhalb des Referenzbereichs: A und B. Neueste Messung vom 01.05.2025.', 'Ruhepuls weicht vom eigenen Verlauf ab.']);
  assert.equal(headline(g({ bewertet: 2, im_bereich: 2 })).title, 'Laborwerte im Referenzbereich');
  assert.equal(headline(g({})).title, 'Noch nichts zum Einordnen');
  assert.match(headline(g({ bewertet: 9, ausserhalb: ['A', 'B', 'C', 'D', 'E', 'F', 'G'] })).details[0], /A, B, C, D, E und 2 weitere/);
});
