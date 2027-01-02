import crypto from 'node:crypto';
import { QUANTITIES, AppleHealthError } from './apple-health.js';
import { NUTRITION } from './nutrition.js';
import { FITNESS } from './fitness.js';
import { isDay } from './trends.js';

// Automatischer Import: Die App Health Auto Export schickt Tageswerte als JSON.
// Format: { data: { metrics: [{ name, units, data: [{ date: "2024-02-06 00:00:00 +0100", qty }] }] } }
// https://help.healthyapps.dev/en/health-auto-export/export-format/health-metrics

const HK = 'HKQuantityTypeIdentifier';
const LIVE = new Map([
  ['blood_pressure_systolic', QUANTITIES[`${HK}BloodPressureSystolic`]],
  ['blood_pressure_diastolic', QUANTITIES[`${HK}BloodPressureDiastolic`]],
  ['resting_heart_rate', QUANTITIES[`${HK}RestingHeartRate`]],
  ['heart_rate_variability', QUANTITIES[`${HK}HeartRateVariabilitySDNN`]],
  ['heart_rate_variability_sdnn', QUANTITIES[`${HK}HeartRateVariabilitySDNN`]],
  ['weight_body_mass', QUANTITIES[`${HK}BodyMass`]],
  ['body_mass', QUANTITIES[`${HK}BodyMass`]],
  ['step_count', QUANTITIES[`${HK}StepCount`]],
  ['active_energy', QUANTITIES[`${HK}ActiveEnergyBurned`]],
  ['sleep_analysis', { parameter: 'Schlaf', unit: 'h', mode: 'sleep', digits: 2, factors: { hr: 1, h: 1, min: 1 / 60 } }],
  ...[...FITNESS, ...NUTRITION].map((n) => [n.live, n.q]),
]);

const SETTINGS = 'Bitte in Health Auto Export «Summarize Data» einschalten und als Zeitgruppe «Day» wählen.';

const digest = (s) => crypto.createHash('sha256').update(s).digest();

// Vergleich in konstanter Zeit. Ohne gesetzten Schlüssel ist nie etwas gültig.
export function validToken(header, token) {
  const given = /^Bearer +(\S+)$/i.exec(header || '')?.[1];
  return !!token && !!given && crypto.timingSafeEqual(digest(given), digest(token));
}

// Ergebnis: { rows: [{ day, parameter, value, unit }], ignored, skipped }
export function parseLive(body, period = '') {
  const metrics = body?.data?.metrics;
  if (!Array.isArray(metrics)) throw new AppleHealthError('Kein gültiges Format von Health Auto Export.');
  // Damit kämen nur die Stunden seit dem letzten Senden, und eine Teilsumme würde den ganzen Tag überschreiben
  if (/since last sync/i.test(period)) throw new AppleHealthError('Der Zeitraum «Since Last Sync» liefert unvollständige Tage. Bitte «Default» wählen.');

  const days = new Map(); // Parameter und Tag -> { q, day, list }
  const skipped = new Set();
  let ignored = 0;
  for (const m of metrics) {
    const q = LIVE.get(m?.name);
    if (!q) { skipped.add(String(m?.name).slice(0, 80)); continue; }
    for (const p of Array.isArray(m.data) ? m.data : []) {
      // Einzelne Schlafabschnitte, auch Wachphasen, haben value statt totalSleep
      if (q.mode === 'sleep' && typeof p?.value === 'string') throw new AppleHealthError(`Der Schlaf kommt in einzelnen Abschnitten an. ${SETTINGS}`);
      const raw = q.mode === 'sleep' ? (p?.totalSleep ?? p?.asleep) : p?.qty;
      const value = Number.isFinite(raw) ? raw * (q.factors[m.units] ?? NaN) : NaN;
      const day = String(p?.date || '').slice(0, 10);
      if (!Number.isFinite(value) || value < 0 || !isDay(day)) { ignored++; continue; }
      // 0 heisst hier: nichts gemessen oder nichts eingetragen
      if (value === 0 && q.mode !== 'sum') continue;
      const key = `${q.parameter}|${day}`;
      if (!days.has(key)) days.set(key, { q, day, list: [] });
      days.get(key).list.push(value);
    }
  }

  const rows = [...days.values()].map(({ q, day, list }) => {
    if (list.length > 1 && q.mode !== 'mean') throw new AppleHealthError(`Für ${q.parameter} kommen mehrere Werte pro Tag an. ${SETTINGS}`);
    const f = 10 ** q.digits;
    const value = list.reduce((a, b) => a + b, 0) / list.length;
    return { day, parameter: q.parameter, value: Math.round(value * f) / f, unit: q.unit };
  });
  return { rows, ignored, skipped: [...skipped] };
}
