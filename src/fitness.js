// Werte der Karte «Fitness» aus Apple Health. live: Name in der App Health Auto Export.
// VO₂max hat je nach Quelle eine andere Schreibweise der Einheit, gemeint ist immer Milliliter pro Kilogramm und Minute.
const VO2_UNITS = ['mL/min·kg', 'mL/kg·min', 'mL/kg/min', 'mL/min/kg', 'mL/(kg·min)', 'mL/(min·kg)'];
const VO2 = Object.fromEntries(VO2_UNITS
  .flatMap((u) => [u, u.replace('·', '*'), u.replace('·', '⋅')])
  .flatMap((u) => [u, u.toLowerCase()])
  .map((u) => [u, 1]));

export const VO2MAX = { parameter: 'VO₂max', unit: 'ml/kg/min', mode: 'mean', digits: 1, factors: VO2 };
export const EXERCISE = { parameter: 'Trainingsminuten', unit: 'min', mode: 'sum', digits: 0, factors: { min: 1, s: 1 / 60, sec: 1 / 60, hr: 60, h: 60 } };
export const FITNESS = [
  { id: 'HKQuantityTypeIdentifierVO2Max', live: 'vo2_max', q: VO2MAX },
  { id: 'HKQuantityTypeIdentifierAppleExerciseTime', live: 'apple_exercise_time', q: EXERCISE },
];
// Nur diese beiden sind neu. Ruhepuls und HRV stehen schon in apple-health.js.
export const FITNESS_PARAMETERS = [VO2MAX.parameter, 'Ruhepuls', 'HRV', EXERCISE.parameter];

// rows: { day, parameter, value }, nach Tag sortiert. last: letzter Tag mit irgendeinem Apple-Wert,
// daran erkennt die Karte, ob eine Woche beim Import schon zu Ende war.
export function fitnessView(rows, last) {
  const series = Object.fromEntries(FITNESS_PARAMETERS.map((p) => [p, []]));
  for (const { day, parameter, value } of rows) series[parameter].push({ day, value });
  return { last: last ?? null, series };
}
