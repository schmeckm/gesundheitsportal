import crypto from 'node:crypto';
import { QUANTITIES, AppleHealthError } from './apple-health.js';
import { NUTRITION } from './nutrition.js';
import { FITNESS } from './fitness.js';
import { BODY, SYSTOLIC, DIASTOLIC, SLEEP_STAGES, convert } from './body-values.js';
import { isDay } from './trends.js';

// Automatischer Import: Die App Health Auto Export schickt Tageswerte und Trainings als JSON.
// Format: { data: { metrics: [{ name, units, data: [{ date: "2024-02-06 00:00:00 +0100", qty, source }] }], workouts: [...] } }
// https://help.healthyapps.dev/en/health-auto-export/export-format/health-metrics
// Der Tag ist immer der vor Ort: Er steht schon so im Datum, Zeitzone und Sommerzeit ändern ihn nicht.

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
  ...BODY.flatMap((b) => b.live.map((name) => [name, b.q])),
]);

const SETTINGS = 'Bitte in Health Auto Export «Summarize Data» einschalten und als Zeitgruppe «Day» wählen.';
const MAX_WORKOUTS = 5000;

const digest = (s) => crypto.createHash('sha256').update(s).digest();

// Vergleich in konstanter Zeit. Ohne gesetzten Schlüssel ist nie etwas gültig.
export function validToken(header, token) {
  const given = /^Bearer +(\S+)$/i.exec(header || '')?.[1];
  return !!token && !!given && crypto.timingSafeEqual(digest(given), digest(token));
}

const text = (s, max) => (typeof s === 'string' ? s.replace(/[\s\p{Cc}]+/gu, ' ').trim().slice(0, max) : '') || null;
const raw = (v, unit) => `${v} ${unit}`;

// Was in einem Punkt steckt: [Wert, Vorschrift]. Blutdruck und Schlaf tragen mehrere Werte.
function valuesOf(name, q, p) {
  if (name === 'blood_pressure') return [[p?.systolic, SYSTOLIC], [p?.diastolic, DIASTOLIC]];
  if (name === 'sleep_analysis') return [[p?.totalSleep ?? p?.asleep, q], ...SLEEP_STAGES.filter(([k]) => p?.[k] > 0).map(([k, stage]) => [p[k], stage])];
  if (name === 'heart_rate') return [[p?.Avg ?? p?.qty, q]];
  return [[p?.qty, q]];
}

// Ergebnis: { rows: [{ day, parameter, value, unit, device, raw }], workouts, ignored, skipped }
export function parseLive(body, period = '') {
  const metrics = body?.data?.metrics ?? (Array.isArray(body?.data?.workouts) ? [] : undefined);
  if (!Array.isArray(metrics)) throw new AppleHealthError('Kein gültiges Format von Health Auto Export.');
  // Damit kämen nur die Stunden seit dem letzten Senden, und eine Teilsumme würde den ganzen Tag überschreiben
  if (body.data.metrics && /since last sync/i.test(period)) throw new AppleHealthError('Der Zeitraum «Since Last Sync» liefert unvollständige Tage. Bitte «Default» wählen.');

  const days = new Map(); // Parameter und Tag -> { q, day, list, device, raw }
  const skipped = new Set();
  let ignored = 0;
  for (const m of metrics) {
    const q = m?.name === 'blood_pressure' ? SYSTOLIC : LIVE.get(m?.name);
    if (!q) { skipped.add(String(m?.name).slice(0, 80)); continue; }
    for (const p of Array.isArray(m.data) ? m.data : []) {
      // Einzelne Schlafabschnitte, auch Wachphasen, haben value statt totalSleep
      if (q.mode === 'sleep' && typeof p?.value === 'string') throw new AppleHealthError(`Der Schlaf kommt in einzelnen Abschnitten an. ${SETTINGS}`);
      const day = String(p?.date || '').slice(0, 10);
      for (const [given, to] of valuesOf(m.name, q, p)) {
        const value = Number.isFinite(given) ? convert(given, Object.hasOwn(to.factors, m.units) ? to.factors[m.units] : NaN) : NaN;
        if (!Number.isFinite(value) || value < 0 || !isDay(day)) { ignored++; continue; }
        // 0 heisst hier: nichts gemessen oder nichts eingetragen
        if (value === 0 && to.mode !== 'sum') continue;
        const key = `${to.parameter}|${day}`;
        if (!days.has(key)) days.set(key, { q: to, day, list: [], device: text(p.source, 120), raw: raw(given, m.units) });
        days.get(key).list.push(value);
      }
    }
  }

  const rows = [...days.values()].map(({ q, day, list, device, raw: original }) => {
    if (list.length > 1 && q.mode !== 'mean') throw new AppleHealthError(`Für ${q.parameter} kommen mehrere Werte pro Tag an. ${SETTINGS}`);
    const f = 10 ** q.digits;
    const value = list.reduce((a, b) => a + b, 0) / list.length;
    return { day, parameter: q.parameter, value: Math.round(value * f) / f, unit: q.unit, device, raw: list.length > 1 ? `Mittel aus ${list.length} Messungen` : original };
  });
  const { workouts, bad } = readWorkouts(body.data.workouts);
  return { rows, workouts, ignored: ignored + bad, skipped: [...skipped] };
}

const KM = { km: 1, m: 0.001, mi: 1.609344, yd: 0.0009144 };
const KCAL = { kcal: 1, Cal: 1, kJ: 1 / 4.184 };
const WHEN = /^(\d{4}-\d\d-\d\d) (\d\d:\d\d):\d\d [+-]\d\d:?\d\d$/;

function readWorkouts(list) {
  const workouts = [];
  let bad = 0;
  if (list != null && !Array.isArray(list)) throw new AppleHealthError('Kein gültiges Format von Health Auto Export.');
  if (list?.length > MAX_WORKOUTS) throw new AppleHealthError(`Höchstens ${MAX_WORKOUTS} Trainings pro Sendung. Bitte einen kürzeren Zeitraum wählen.`);
  const amount = (o, factors, digits) => {
    const v = Number.isFinite(o?.qty) && Object.hasOwn(factors, o.units) ? o.qty * factors[o.units] : NaN;
    return v >= 0 ? Math.round(v * 10 ** digits) / 10 ** digits : null;
  };
  const beats = (v) => { const n = Number.isFinite(v) ? v : v?.qty; return n > 0 && n < 300 ? Math.round(n) : null; };
  for (const w of list || []) {
    const start = WHEN.exec(w?.start || '');
    const end = WHEN.exec(w?.end || '');
    const name = text(w?.name, 80);
    if (!start || !isDay(start[1]) || !name) { bad++; continue; }
    workouts.push({
      // Ältere Fassungen der App schicken keine Kennung. Beginn und Art genügen dann.
      external_id: text(w.id, 80) || `${w.start}|${name}`, name,
      started_at: `${start[1]}T${start[2]}`, ended_at: end ? `${end[1]}T${end[2]}` : null,
      minutes: Number.isFinite(w.duration) && w.duration >= 0 ? Math.round(w.duration / 6) / 10 : null,
      energy_kcal: amount(w.activeEnergyBurned, KCAL, 0), distance_km: amount(w.distance, KM, 2),
      avg_hr: beats(w.avgHeartRate ?? w.heartRate?.avg), max_hr: beats(w.maxHeartRate ?? w.heartRate?.max),
      device: text(w.source?.name ?? w.source, 120),
    });
  }
  return { workouts, bad };
}
