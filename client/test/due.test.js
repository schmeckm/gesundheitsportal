import test from 'node:test';
import assert from 'node:assert/strict';
import { addTo, dueOf } from '../src/due.js';

test('Termin aus der Frist im Bericht', () => {
  assert.equal(addTo('2020-01-31', { n: 1, unit: 'monate' }), '2020-02-29');
  assert.equal(addTo('2020-11-15', { n: 3, unit: 'monate' }), '2021-02-15');
  assert.equal(addTo('2020-02-29', { n: 1, unit: 'jahre' }), '2021-02-28');
  assert.equal(addTo('2020-12-25', { n: 2, unit: 'wochen' }), '2021-01-08');
  assert.equal(addTo('', { n: 1, unit: 'tage' }), '');
  assert.equal(addTo('2020-01-01', null), '');
});

test('Von Hand gesetzter oder geleerter Termin gewinnt', () => {
  const after = { n: 1, unit: 'tage' };
  assert.deepEqual([null, '', '2020-05-05'].map((due) => dueOf({ due, after }, '2020-01-01')), ['2020-01-02', '', '2020-05-05']);
});
