import test from 'node:test';
import assert from 'node:assert/strict';
import { startDay, period, seriesKey, choose } from '../src/dashboard.js';

test('Zeitfenster zählt den letzten Tag mit und trennt leere Bereiche und Grenzwerte', () => {
  const end = '2024-03-01';
  assert.equal(startDay(end, 7), '2024-02-24');
  const pts = [{ day:'2024-02-23', value:7 }, { day:'2024-02-24T09:00', value:3 }, {day:end,value:5}, {day:'2024-03-02',value:9}];
  assert.equal(period(pts, end, 7).diff, 2);
  assert.equal(period(pts, end, 0).diff, -2);
  assert.equal(period(pts, '2020-01-01', 90).last, undefined);
  assert.equal(period(pts.slice(2), end, 7).diff, null);
  for (const field of [{sign:'<'},{value2:2}]) assert.equal(period([pts[1],{...pts[2], ...field}],end,7).diff,null);
});

test('Die Wahl trennt Einheiten, berücksichtigt Favoriten und zeigt maximal acht Kacheln', () => {
  const series = Array.from({length:10},(_,i)=>({parameter:'A',unit:String(i),points:[{day:'2025-01-01'}]}));
  const pick = {parameter:'B',unit:'kg',points:[{day:'2025-01-01'}]};
  assert.deepEqual(choose(series, [], [seriesKey(series[4])]), [series[4]]);
  const auto = choose([...series,pick], ['B'], []);
  assert.equal(auto.length,8);
  assert.equal(auto[0],pick);
});
