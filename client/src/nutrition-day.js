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

export const ENERGY_GOALS = [
  { id: 'halten', label: 'Gewicht halten', kcal: 0 },
  { id: 'abnehmen', label: 'Moderates Abnehmen (−400 kcal)', kcal: -400 },
  { id: 'aufbau', label: 'Langsamer Aufbau (+250 kcal)', kcal: 250 },
];

export const ACTIVITY = [
  { id: 'wenig', label: 'Wenig aktiv (Büro)', pal: 1.2, kcalKg: 25 },
  { id: 'moderat', label: 'Moderat aktiv', pal: 1.55, kcalKg: 30 },
  { id: 'sehr', label: 'Sehr aktiv', pal: 1.725, kcalKg: 35 },
];

// Atwater-nahe Faktoren der Richtlinie, nur für den Vorschlag. Der Teller bleibt bei 4, 4 und 9.
export const GUIDE_KCAL = { protein: 4.1, fat: 9.3, carb: 4.1 };

export function ageOn(birth, day) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(birth || '') || !/^\d{4}-\d{2}-\d{2}$/.test(day || '')) return null;
  let age = Number(day.slice(0, 4)) - Number(birth.slice(0, 4));
  if (day.slice(5) < birth.slice(5)) age -= 1;
  return age >= 0 && age < 130 ? age : null;
}

export function mifflin({ kg, cm, age, sex }) {
  if (!(kg > 0) || !(cm > 0) || !(age > 0)) return null;
  if (sex === 'männlich') return 10 * kg + 6.25 * cm - 5 * age + 5;
  if (sex === 'weiblich') return 10 * kg + 6.25 * cm - 5 * age - 161;
  return null;
}

const clampEnergy = (n) => Math.min(8000, Math.max(500, Math.round(n)));

export function energyTarget({ kg, cm, age, sex, activity, goal }) {
  const act = ACTIVITY.find((a) => a.id === activity);
  const aim = ENERGY_GOALS.find((g) => g.id === goal);
  if (!(kg > 0) || !act || !aim) return null;
  const bmr = mifflin({ kg, cm, age, sex });
  const method = bmr != null ? 'mifflin' : 'gewicht';
  const tdee = method === 'mifflin' ? bmr * act.pal : kg * act.kcalKg;
  const target = Math.round(tdee + aim.kcal);
  const low = clampEnergy(target - 100);
  const high = clampEnergy(target + 100);
  if (low > high) return { error: 'Die geschätzte Energie liegt ausserhalb von 500 bis 8000 kcal.' };
  return { method, bmr: bmr == null ? null : Math.round(bmr), tdee: Math.round(tdee), target, low, high, pal: act.pal, kcalKg: act.kcalKg, goalKcal: aim.kcal };
}

function shareFromGrams(proteinG, fatG, carbG) {
  const energy = {
    'Eiweiss (Ernährung)': proteinG * GUIDE_KCAL.protein,
    'Fett (Ernährung)': fatG * GUIDE_KCAL.fat,
    'Kohlenhydrate (Ernährung)': carbG * GUIDE_KCAL.carb,
  };
  const sum = SHARE_NAMES.reduce((a, n) => a + energy[n], 0);
  if (!(sum > 0)) return null;
  const share = Object.fromEntries(SHARE_NAMES.map((n) => [n, Math.round((energy[n] / sum) * 100)]));
  share['Kohlenhydrate (Ernährung)'] += 100 - SHARE_NAMES.reduce((a, n) => a + share[n], 0);
  return SHARE_NAMES.every((n) => share[n] >= 1 && share[n] <= 98) ? share : null;
}

// Vorschlag für von-bis und Soll %. Fehlt Grösse, Alter oder ein binäres Geschlecht, gilt die Gewichts-Faustformel.
export function guidePlan({ kg, cm, age, sex, activity, goal, proteinFactor }) {
  const energy = energyTarget({ kg, cm, age, sex, activity, goal });
  if (!energy) return null;
  if (energy.error) return energy;
  if (!(proteinFactor > 0)) return null;
  const proteinHighFactor = Math.min(2, proteinFactor + 0.2);
  const bands = {
    'Energie (Ernährung)': { low: energy.low, high: energy.high },
    'Eiweiss (Ernährung)': { low: proteinGrams(kg, proteinFactor), high: proteinGrams(kg, proteinHighFactor) },
    'Fett (Ernährung)': { low: Math.round(kg * 0.8), high: Math.round(kg * 1.0) },
  };
  const carbLow = Math.round((energy.low - bands['Eiweiss (Ernährung)'].high * GUIDE_KCAL.protein - bands['Fett (Ernährung)'].high * GUIDE_KCAL.fat) / GUIDE_KCAL.carb);
  const carbHigh = Math.round((energy.high - bands['Eiweiss (Ernährung)'].low * GUIDE_KCAL.protein - bands['Fett (Ernährung)'].low * GUIDE_KCAL.fat) / GUIDE_KCAL.carb);
  if (carbLow < 0 || carbHigh < carbLow || carbHigh > 800) return { error: 'Mit diesen Zahlen bleibt keine passende Kohlenhydrat-Bandbreite.' };
  bands['Kohlenhydrate (Ernährung)'] = { low: carbLow, high: carbHigh };
  const mid = (b) => (b.low + b.high) / 2;
  const share = shareFromGrams(mid(bands['Eiweiss (Ernährung)']), mid(bands['Fett (Ernährung)']), mid(bands['Kohlenhydrate (Ernährung)']));
  if (!share) return { error: 'Mit diesen Zahlen ergibt sich keine Soll-Aufteilung.' };
  return { energy, bands, share, proteinFactor, proteinHighFactor, fallback: energy.method === 'gewicht' };
}

export function shareSum(form) {
  const values = SHARE_NAMES.map((n) => form[n]?.share).map((s) => (s === '' || s == null ? null : Number(String(s).replace(',', '.'))));
  if (values.some((v) => v == null || !Number.isFinite(v))) return null;
  return values.reduce((a, b) => a + b, 0);
}

export function weightChoices({ weight, goal }) {
  return [
    weight && { id: 'aktuell', label: `Aktuelles Gewicht, ${weight.value.toLocaleString('de-CH')} kg`, kg: weight.value },
    goal?.start_value != null && { id: 'start', label: `Startgewicht, ${goal.start_value.toLocaleString('de-CH')} kg`, kg: goal.start_value },
    goal?.target != null && { id: 'ziel', label: `Zielgewicht, ${goal.target.toLocaleString('de-CH')} kg`, kg: goal.target },
  ].filter(Boolean);
}
