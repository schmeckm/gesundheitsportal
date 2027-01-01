// Rechenregeln der Karte «Ernährung», ohne Oberfläche, damit sie sich testen lassen.
const DAY_MS = 86400000;
const WINDOW = 30;
const MIN_DAYS = 7; // mit weniger Tagen wäre der Durchschnitt Zufall

// days: [{ day, values: { Name: Zahl } }], aufsteigend. Kalendertage vor dem gewählten, Tage ohne Eintrag zählen nicht mit.
export function averageBefore(days, day, name) {
  const list = valuesBefore(days, day, name);
  return list.length < MIN_DAYS ? null : list.reduce((a, b) => a + b, 0) / list.length;
}

export function valuesBefore(days, day, name) {
  const from = new Date(Date.parse(`${day}T00:00:00Z`) - WINDOW * DAY_MS).toISOString().slice(0, 10);
  return days.filter((d) => d.day >= from && d.day < day && d.values[name] != null).map((d) => d.values[name]);
}

// Nächster Tag mit Einträgen davor und danach
export const neighbours = (days, day) => ({
  prev: days.findLast((d) => d.day < day)?.day ?? null,
  next: days.find((d) => d.day > day)?.day ?? null,
});

export const KCAL = { 'Eiweiss (Ernährung)': 4, 'Kohlenhydrate (Ernährung)': 4, 'Fett (Ernährung)': 9 };
export const SHARE_NAMES = Object.keys(KCAL);
export const SHARE_SLACK = 5;

const round = (x) => Math.round(x);

// Anteile an der Energie aus Eiweiss, Kohlenhydraten und Fett. Fehlt ein Wert, gibt es keinen Teller.
export function plateOf(values) {
  if (!values) return null;
  if (SHARE_NAMES.some((n) => values[n] == null)) return null;
  const energy = Object.fromEntries(SHARE_NAMES.map((n) => [n, values[n] * KCAL[n]]));
  const sum = SHARE_NAMES.reduce((a, n) => a + energy[n], 0);
  if (!(sum > 0)) return null;
  const share = Object.fromEntries(SHARE_NAMES.map((n) => [n, round((energy[n] / sum) * 100)]));
  share[SHARE_NAMES[0]] += 100 - SHARE_NAMES.reduce((a, n) => a + share[n], 0);
  return { share, kcal: round(sum) };
}

export function ratioOk(ist, soll) {
  if (!ist || !soll) return null;
  return SHARE_NAMES.every((n) => Math.abs(ist[n] - soll[n]) <= SHARE_SLACK);
}

export function bandPlace(value, low, high) {
  if (value == null || (low == null && high == null)) return null;
  if (low != null && value < low) return 'under';
  if (high != null && value > high) return 'over';
  return 'in';
}

export function bandText(place) {
  return { in: 'in der Bandbreite', under: 'unter der Bandbreite', over: 'über der Bandbreite' }[place] || '';
}

// Auswahl für die Eiweissrechnung. Das Portal setzt keinen Faktor selbst.
export const PROTEIN_GOALS = [
  { id: '0.8', g: 0.8, label: '0.8 g pro kg, DGE Erwachsene' },
  { id: '1.0', g: 1.0, label: '1.0 g pro kg, DGE ab 65' },
  { id: '1.4', g: 1.4, label: '1.4 g pro kg, ISSN untere Angabe' },
  { id: '1.6', g: 1.6, label: '1.6 g pro kg' },
  { id: '2.0', g: 2.0, label: '2.0 g pro kg, ISSN obere Angabe' },
];

export function proteinGrams(kg, factor) {
  if (!(kg > 0) || !(factor > 0)) return null;
  return Math.round(kg * factor);
}

export function weightChoices({ weight, goal }) {
  return [
    weight && { id: 'aktuell', label: `Aktuelles Gewicht, ${weight.value.toLocaleString('de-CH')} kg`, kg: weight.value },
    goal?.start_value != null && { id: 'start', label: `Startgewicht, ${goal.start_value.toLocaleString('de-CH')} kg`, kg: goal.start_value },
    goal?.target != null && { id: 'ziel', label: `Zielgewicht, ${goal.target.toLocaleString('de-CH')} kg`, kg: goal.target },
  ].filter(Boolean);
}
