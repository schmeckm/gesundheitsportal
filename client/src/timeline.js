// Anordnung der Zeitachse, ohne React, damit sie sich testen lässt
const DAY = 86400000;
const YEAR = 365.25 * DAY;
const MAX_WIDTH = 5000; // reicht die Zeit Jahrzehnte zurück, rückt alles zusammen

export function layoutTimeline(items, years, now) {
  const time = (day) => Date.parse(day);
  const oldest = Math.min(now, ...items.map((i) => time(i.day)));
  // Kürzere Zeiträume nur anbieten, wenn es ältere Einträge gibt
  const spans = [1, 5, 10].filter((n) => now - oldest > n * YEAR).concat(0);
  const from = years ? now - years * YEAR : oldest;
  // Was vorher begann und noch andauert, bleibt sichtbar
  const shown = items.filter((i) => time(i.to || i.day) >= from).map((i) => (time(i.day) < from ? { ...i, date: i.date || i.day, day: new Date(from).toISOString().slice(0, 10) } : i));
  const min = from - 7 * DAY;
  const max = Math.max(now, ...shown.map((i) => time(i.day))) + 7 * DAY;
  const px = Math.min(12, MAX_WIDTH / ((max - min) / DAY));
  const x = (t) => Math.round(((t - min) / DAY) * px);
  const width = Math.ceil(((max - min) / DAY) * px) + 12;

  // Beschriftung je Monat, bei wenig Platz je Jahr oder alle paar Jahre
  const months = px * 30 >= 40;
  const step = months ? 1 : 12 * Math.ceil(40 / (px * 365));
  const ticks = [];
  const d = new Date(min);
  d.setHours(0, 0, 0, 0);
  if (months) d.setDate(1); else d.setMonth(0, 1);
  for (; d.getTime() < max; d.setMonth(d.getMonth() + step)) {
    if (d.getTime() >= min) ticks.push({ x: x(d.getTime()), label: months ? d.toLocaleDateString('de-CH', { month: 'short', year: '2-digit' }) : String(d.getFullYear()) });
  }
  return { shown, spans, width, ticks, xOf: (day) => x(time(day)) };
}

// Punkte, die sich verdecken würden, werden einer. Antippen zeigt alle Einträge.
export function groupDots(items, xOf) {
  const out = [];
  for (const i of [...items].sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0))) {
    const at = xOf(i.day);
    const last = out.at(-1);
    if (last && at - last.x < 11) last.items.push(i);
    else out.push({ x: at, items: [i] });
  }
  return out;
}
