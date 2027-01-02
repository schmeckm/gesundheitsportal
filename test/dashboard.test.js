import test from 'node:test';
import assert from 'node:assert/strict';
import { thyroidHistory, validSelection } from '../src/dashboard.js';

test('Dashboard-Auswahl ist eindeutig und begrenzt', () => {
  assert.equal(validSelection([]), true);
  assert.equal(validSelection(['A','B']), true);
  for (const invalid of [null, {}, [1], ['A','A'], [''], Array.from({length:9},(_,i)=>String(i))]) {
    assert.equal(validSelection(invalid), false);
  }
});

test('Verlauf trennt Antikörper von Thyreoglobulin und übernimmt die tatsächlichen Einnahmetage', () => {
  const measured_on = '2026-04-02';
  const labs = ['Anti-TPO','Tg-AK','TSH basal','Freies T4','fT3','Thyreoglobulin','TSH-Rezeptor-Antikörper','LDL']
    .map(parameter => ({parameter, measured_on, value: 2, value_text: '<2'}));
  const rows = thyroidHistory(labs, [
    { medication: 'L-Thyroxin', dose: 'Test A', taken_at: '2026-04-01T23:05:00Z' },
    { medication: 'Levothyroxin', dose: 'Test B', taken_at: '2026-03-31T07:00' },
    { medication: 'Sonstiges', taken_at: '2026-04-02T07:00' },
  ], [{day:measured_on,energie:3}], [{at:'2026-04-02T08:00',name:'Test'}]);
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[0].labs.map(r=>r.label), ['TPO-AK','Tg-AK','TSH','fT4','fT3']);
  assert.equal(rows[0].labs[0].value_text, '<2');
  assert.equal(rows[0].intakes.length, 1);
  assert.equal(rows[0].intakes[0].time, '01:05');
  assert.equal(rows[0].checkin.energie, 3);
  assert.equal(rows[0].symptoms[0].name, 'Test');
  assert.equal(rows[1].intakes[0].dose, 'Test B');
  assert.equal(rows[1].labs.length, 0);
});

test('Dosisangaben werden nur für dasselbe Mittel und denselben Einnahmezeitpunkt verglichen', () => {
  const items = ['A', ' A ', 'B', 'C'].map((dose,i) => ({
    dose, taken_at: '2026-04-0' + (i+1) + 'T07:00', medication:'Euthyrox', slot:i===3?'abends':'morgens'
  }));
  assert.deepEqual(thyroidHistory([],items,[],[]).map(r=>r.intakes[0].previous),[null,' A ',null,null]);
});
