const preferred = ['Gewicht', 'Blutdruck', 'Ruhepuls', 'Schlaf', 'Schritte', 'HbA1c', 'TSH', 'LDL'];
export const seriesKey = s => JSON.stringify([s.parameter, s.unit || '']);
export const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Zurich' });
export const ranges = [7, 30, 90, 365, 0];

export function startDay(end, days) {
  if (!days) return '0001-01-01';
  const d = new Date(end + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() - days + 1);
  return d.toISOString().slice(0, 10);
}

export function choose(series, favorites, keys) {
  const byKey = new Map(series.map(s => [seriesKey(s), s]));
  if (keys.length) return keys.map(k => byKey.get(k)).filter(Boolean);
  const rank = [...new Set([...favorites, ...preferred])];
  const score = s => rank.includes(s.parameter) ? rank.indexOf(s.parameter) : rank.length;
  return [...series].sort((a, b) => score(a) - score(b) || b.points.at(-1).day.localeCompare(a.points.at(-1).day)).slice(0, 8);
}

export function period(points, end, days) {
  const start = startDay(end, days);
  const visible = points.filter(p => p.day.slice(0,10) >= start && p.day.slice(0,10) <= end && Number.isFinite(p.value));
  const first = visible[0], last = visible.at(-1);
  // Ein Grenzwert oder eine zweite Messkomponente ist kein einfacher Zahlenvergleich.
  const diff = first && first.day.slice(0,10) !== last.day.slice(0,10) &&
    !first.sign && !last.sign && first.value2 == null && last.value2 == null
    ? last.value - first.value : null;
  return { visible, last, diff };
}
