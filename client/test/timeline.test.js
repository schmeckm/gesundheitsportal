import test from 'node:test';
import assert from 'node:assert/strict';
import { layoutTimeline, groupDots } from '../src/timeline.js';
import { sortPages, movePage } from '../src/pages.js';
import { period } from '../src/partial-date.js';

const now = Date.parse('2020-06-01');

test('Zeitachse: Jahrzehnte passen, kurze Zeiträume zeigen Andauerndes', () => {
  const items = [{ day: '1985-01-01', to: '2020-06-01', label: 'a' }, { day: '1990-01-01', to: null, label: 'b' }, { day: '2020-05-01', label: 'c' }];
  const all = layoutTimeline(items, 0, now);
  assert.deepEqual(all.spans, [1, 5, 10, 0]);
  assert.ok(all.width <= 5020);
  assert.ok(all.ticks.every((t, i) => !i || t.x - all.ticks[i - 1].x >= 38));
  const year = layoutTimeline(items, 1, now);
  assert.deepEqual(year.shown.map((i) => [i.label, i.date]), [['a', '1985-01-01'], ['c', undefined]]);
  const short = layoutTimeline([{ day: '2020-05-01' }], 0, now);
  assert.deepEqual([short.spans, short.xOf('2020-05-02') - short.xOf('2020-05-01')], [[0], 12]);
});

test('Punkte am selben Tag werden zusammengefasst', () => {
  const g = groupDots([{ day: '2018-01-01' }, { day: '2017-01-01' }, { day: '2018-01-01' }], (d) => Number(d.slice(0, 4)) * 100);
  assert.deepEqual(g.map((x) => x.items.length), [1, 2]);
});

test('Seiten sortieren und verschieben, Zeitraum als Text', () => {
  const f = ['Scan 10.jpg', 'Scan 2.jpg', 'Scan 1.jpg'].map((name) => ({ name }));
  assert.deepEqual(sortPages(f).map((x) => x.name), ['Scan 1.jpg', 'Scan 2.jpg', 'Scan 10.jpg']);
  assert.deepEqual(movePage(['a', 'b', 'c'], 2, -1), ['a', 'c', 'b']);
  assert.equal(period({ kind: 'diagnose', status: 'bestaetigt', begin_on: '2018' }), 'seit 2018');
  assert.equal(period({ kind: 'eingriff', begin_on: '2018-05', end_on: '2018-06' }), '05.2018 bis 06.2018');
});
