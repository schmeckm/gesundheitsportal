// Termin aus einer Frist im Bericht ("in 3 Monaten"), gerechnet ab dem Datum des Berichts
export function addTo(day, after) {
  if (!after || !/^\d{4}-\d{2}-\d{2}$/.test(day || '')) return '';
  const [y, m, d] = day.split('-').map(Number);
  if (after.unit === 'tage' || after.unit === 'wochen') {
    return iso(new Date(Date.UTC(y, m - 1, d + after.n * (after.unit === 'wochen' ? 7 : 1))));
  }
  const months = after.n * (after.unit === 'jahre' ? 12 : 1);
  const last = new Date(Date.UTC(y, m + months, 0)).getUTCDate(); // 31. Januar + 1 Monat = 28. oder 29. Februar
  return iso(new Date(Date.UTC(y, m - 1 + months, Math.min(d, last))));
}
const iso = (date) => (Number.isNaN(date.getTime()) ? '' : date.toISOString().slice(0, 10));

// null = noch nicht von Hand geändert, dann gilt die Frist
export const dueOf = (s, docDate) => s.due ?? addTo(docDate, s.after);
