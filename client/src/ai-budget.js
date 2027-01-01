// Ab 80 Prozent der Monatsgrenze warnt das Portal
export const budgetState = ({ spent, limit }) => (limit == null ? '' : spent >= limit ? 'full' : spent >= limit * 0.8 ? 'near' : '');

// Die letzten sechs Monate bis heute, Monate ohne Aufruf mit null
export function lastMonths({ month, spent, earlier, since }) {
  const [y, m] = month.split('-').map(Number);
  const first = [since.slice(0, 7), ...earlier.map((e) => e.month)].sort()[0];
  return Array.from({ length: 6 }, (_, i) => new Date(Date.UTC(y, m - 1 - i, 1)).toISOString().slice(0, 7))
    .filter((x) => x >= first)
    .map((x) => ({ month: x, cost: x === month ? spent : earlier.find((e) => e.month === x)?.cost || 0 }));
}
