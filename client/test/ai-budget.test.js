import test from 'node:test';
import assert from 'node:assert/strict';
import { budgetState, lastMonths } from '../src/ai-budget.js';

test('Warnung ab 80 Prozent der Monatsgrenze', () => {
  assert.equal(budgetState({ spent: 50, limit: null }), '');
  assert.equal(budgetState({ spent: 7.99, limit: 10 }), '');
  assert.equal(budgetState({ spent: 8, limit: 10 }), 'near');
  assert.equal(budgetState({ spent: 10, limit: 10 }), 'full');
});

test('Verlauf über den Jahreswechsel, Lücken mit null, nichts vor Beginn der Zählung', () => {
  const d = { month: '2027-02', spent: 3, since: '2026-11-20', earlier: [{ month: '2027-01', cost: 2 }, { month: '2026-11', cost: 1 }] };
  assert.deepEqual(lastMonths(d), [{ month: '2027-02', cost: 3 }, { month: '2027-01', cost: 2 }, { month: '2026-12', cost: 0 }, { month: '2026-11', cost: 1 }]);
  assert.equal(lastMonths({ ...d, since: '2020-01-01' }).length, 6);
});
