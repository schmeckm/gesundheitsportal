// Rechenregeln der Karte «Fitness», ohne Oberfläche, damit sie sich testen lassen.
import { DAY_MS, toMs, weekStart } from './overview.js';

const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
const shift = (day, n) => new Date(toMs(day) + n * DAY_MS).toISOString().slice(0, 10);

// Mittel der letzten Tage gegen das Mittel der Tage davor. Gezählt wird ab der letzten Messung, nicht ab heute,
// damit auch ein älterer Import einen Vergleich zeigt. null, wenn es zu wenige Messungen gibt.
// points: [{ day, value }], aufsteigend
export function compare(points, { recent, base, minRecent, minBase }) {
  const to = points.at(-1)?.day;
  if (!to) return null;
  const from = shift(to, -recent);
  const start = shift(from, -base);
  const now = points.filter((p) => p.day > from).map((p) => p.value);
  const before = points.filter((p) => p.day > start && p.day <= from).map((p) => p.value);
  if (now.length < minRecent || before.length < minBase) return null;
  return { to, now: mean(now), before: mean(before), count: [now.length, before.length] };
}

// Ruhepuls und HRV gibt es fast täglich, VO₂max nur nach passenden Trainings
export const DAILY = { recent: 7, base: 30, minRecent: 3, minBase: 14 };
export const RARE = { recent: 30, base: 90, minRecent: 1, minBase: 3 };

// Trainingsminuten pro Kalenderwoche, Montag bis Sonntag. Alle Wochen von der ersten bis zur letzten mit Angaben,
// eine Woche ohne Angaben hat sum null, denn ob die Uhr fehlte oder nichts trainiert wurde, ist nicht bekannt.
// open: angebrochen. Am Ende, solange es keinen Apple-Wert nach dem Sonntag gibt (lastDay = letzter Tag mit irgendeinem Wert),
// am Anfang, wenn die Aufzeichnung mitten in der Woche begonnen hat.
export function weeks(points, lastDay) {
  if (!points.length) return [];
  const sums = new Map();
  for (const p of points) {
    const w = weekStart(p.day);
    const s = sums.get(w) || { sum: 0, days: 0 };
    sums.set(w, { sum: s.sum + p.value, days: s.days + 1 });
  }
  const first = points[0].day;
  const last = lastDay > points.at(-1).day ? lastDay : points.at(-1).day;
  const out = [];
  for (let start = weekStart(first); start <= points.at(-1).day; start = shift(start, 7)) {
    const end = shift(start, 6);
    const { sum, days } = sums.get(start) || { sum: null, days: 0 };
    const until = last <= end ? last : null; // Daten reichen nur bis zu diesem Tag
    const since = first > start && first <= end ? first : null;
    out.push({ start, end, sum, days, open: Boolean(until || since), until, since });
  }
  return out;
}

// Günstige Richtung im eigenen Verlauf. Keine medizinische Bewertung.
export const BETTER = { 'VO₂max': 'up', Ruhepuls: 'down', HRV: 'up', Trainingsminuten: 'up' };

export function stepTone(prev, next, better) {
  if (prev == null || next == null || prev === next || !better) return null;
  const up = next > prev;
  return (better === 'up' ? up : !up) ? 'good' : 'bad';
}

export function trendTone(now, before, better) {
  return stepTone(before, now, better);
}

const BEFORE = 4;
const MIN_BEFORE = 3;
// Letzte ganze Woche, das Mittel der vier Wochen davor und die angebrochene Woche am Ende
export function weekSummary(list) {
  const at = list.findLastIndex((w) => !w.open && w.sum != null);
  const before = at < 0 ? [] : list.slice(Math.max(0, at - BEFORE), at).filter((w) => !w.open && w.sum != null).map((w) => w.sum);
  return {
    full: list[at] ?? null,
    before: before.length < MIN_BEFORE ? null : mean(before),
    sums: before,
    current: list.at(-1)?.open ? list.at(-1) : null,
  };
}
