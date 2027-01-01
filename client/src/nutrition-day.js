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
