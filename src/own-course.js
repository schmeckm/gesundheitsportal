// Apple-Tageswerte gegen den eigenen Verlauf und Kopf nach dem Check-in. Reine Funktionen, ohne Datenbank.
// Verglichen wird das Mittel der letzten 7 Tage mit dem Mittel der 30 Tage davor.
// Abweichung heisst: weiter weg als die übliche Schwankung der Tageswerte (eine Standardabweichung).
const DAY_MS = 86400000;
const RECENT = 7;
const BASE = 30;
const MIN_RECENT = 3;
const MIN_BASE = 14;

export const COURSE = ['Ruhepuls', 'HRV', 'Gewicht', 'Schlaf']; // alle Werte, die einem Organ zugeordnet sind
export const CHECKIN_DAYS = 7;
const daysAgo = (day, today) => Math.round((Date.parse(today) - Date.parse(day)) / DAY_MS);
const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
const round = (x) => Math.round(x * 100) / 100;

// points: { day, value }. null, wenn es zu wenige Tage für einen Vergleich gibt
export function rateCourse(points, today) {
  const recent = [];
  const base = [];
  let last = '';
  for (const { day, value } of points) {
    const n = daysAgo(day, today);
    if (n < 0) continue;
    if (n < RECENT) { recent.push(value); if (day > last) last = day; } else if (n < RECENT + BASE) base.push(value);
  }
  if (recent.length < MIN_RECENT || base.length < MIN_BASE) return null;
  const m = mean(base);
  const sd = Math.sqrt(base.reduce((a, x) => a + (x - m) ** 2, 0) / (base.length - 1));
  const now = mean(recent);
  // Bei völlig gleichbleibenden Werten zählt erst mehr als 1 %, sonst schlägt schon Rundung an
  const schwelle = Math.max(sd, Math.abs(m) * 0.01);
  return { letzte_7_tage: round(now), mittel_30_tage: round(m), schwankung: round(schwelle), letzter_tag: last, weicht_ab: Math.abs(now - m) > schwelle };
}

const ITEMS = [['energie', 'Energie'], ['stimmung', 'Stimmung'], ['konzentration', 'Konzentration'], ['schlaf', 'Schlaf']];
const BONE_REGIONS = { nacken: 'Nacken', schulter: 'Schulter', rücken: 'Rücken', kreuz: 'Kreuz', gesäß: 'Gesäß', arme: 'Arme', beine: 'Beine', knie: 'Knie' };
// Auffällig: etwas mit 1 oder 2 von 5 eingeschätzt oder den Kopf angetippt
export function rateCheckin(c, today) {
  if (!c || daysAgo(c.day, today) < 0 || daysAgo(c.day, today) >= CHECKIN_DAYS) return null;
  const angaben = ITEMS.filter(([k]) => c[k] != null).map(([k, name]) => ({ name, wert: c[k] }));
  const kopf = (c.regionen || '').split(',').includes('kopf');
  if (!angaben.length && !kopf) return null;
  return { tag: c.day, angaben, kopf, auffaellig: kopf || angaben.some((a) => a.wert <= 2) };
}
// Angetippte Stellen an Knochen und Gelenken, nur aus den letzten 7 Tagen
export function rateBoneCheckin(c, today) {
  if (!c || daysAgo(c.day, today) < 0 || daysAgo(c.day, today) >= CHECKIN_DAYS) return null;
  const regionen = (c.regionen || '').split(',').map((r) => BONE_REGIONS[r]).filter(Boolean);
  if (!regionen.length) return null;
  return { tag: c.day, angaben: [], regionen, auffaellig: true };
}

// Ergänzt die Organsysteme. Der Referenzbereich entscheidet zuerst, der eigene Verlauf macht Grün höchstens gelb.
export function addCourse(body, { points, checkin, today }) {
  const systeme = body.systeme.map((s) => {
    const apple = s.apple.map((a) => ({ ...a, verlauf: rateCourse(points[a.parameter] || [], today) }));
    const ci = s.id === 'nerven' ? rateCheckin(checkin, today) : s.id === 'knochen' ? rateBoneCheckin(checkin, today) : null;
    const signals = [...apple.filter((a) => a.verlauf).map((a) => a.verlauf.weicht_ab), ...(ci ? [ci.auffaellig] : [])];
    let ampel = s.ampel;
    if (signals.length && (ampel === 'grau' || ampel === 'gruen')) ampel = signals.some(Boolean) ? 'gelb' : 'gruen';
    const days = [s.letzte_messung, !s.werte.length && ci?.tag].filter(Boolean).sort();
    return { ...s, apple, checkin: ci, ampel, letzte_messung: days.at(-1) ?? null };
  });
  return { ...body, systeme };
}

// Eine Zeile für den Kopf der Übersicht, ohne Deutung
export function summarize(body) {
  const all = [...body.systeme.flatMap((s) => s.werte), ...body.ohne_zuordnung];
  const rated = all.filter((w) => w.bewertung !== 'ohne Referenz');
  const inside = rated.filter((w) => w.bewertung === 'im Bereich');
  const days = rated.map((w) => w.datum).sort();
  return {
    bewertet: rated.length,
    im_bereich: inside.length,
    ausserhalb: rated.filter((w) => w.bewertung !== 'im Bereich').map((w) => w.parameter),
    letzte_messung: days.at(-1) ?? null,
    abweichend: body.systeme.flatMap((s) => s.apple).filter((a) => a.verlauf?.weicht_ab).map((a) => a.parameter),
  };
}
