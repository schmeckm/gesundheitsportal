// Weitere Körperwerte aus Apple Health: Waage, Blutdruck- und Blutzuckermessgerät, Apple Watch.
// Sie bleiben im Portal und gehen nicht an die KI (LOCAL_ONLY in analysis.js). live: Name in der App Health Auto Export.
// Die Namen mit * stehen nicht in deren Anleitung, sondern folgen der gleichen Schreibweise. Mit einem echten iPhone prüfen.
const KG = { kg: 1, g: 0.001, lb: 0.45359237, st: 6.35029318 };
const KCAL = { kcal: 1, Cal: 1, kJ: 1 / 4.184, cal: 0.001, J: 1 / 4184 };
const KM = { km: 1, m: 0.001, mi: 1.609344, yd: 0.0009144, ft: 0.0003048 };
const PER_MIN = { 'count/min': 1, bpm: 1 };
// Apple schreibt Anteile (0.97), die App Prozente (97). Unter 1 Prozent liegt keiner dieser Werte.
const percent = (v) => (v <= 1 ? v * 100 : v);
const MGDL = 1 / 18.0156;

const value = (parameter, unit, digits, factors, mode = 'mean') => ({ parameter, unit, mode, digits, factors });
const HK = 'HKQuantityTypeIdentifier';

export const SYSTOLIC = value('Blutdruck systolisch', 'mmHg', 0, { mmHg: 1 });
export const DIASTOLIC = value('Blutdruck diastolisch', 'mmHg', 0, { mmHg: 1 });
const HOURS = { hr: 1, h: 1, min: 1 / 60 };
export const SLEEP_STAGES = [
  ['deep', value('Tiefschlaf', 'h', 2, HOURS)],
  ['rem', value('REM-Schlaf', 'h', 2, HOURS)],
  ['core', value('Kernschlaf', 'h', 2, HOURS)],
];

export const BODY = [
  { id: `${HK}BodyFatPercentage`, live: ['body_fat_percentage'], q: value('Körperfett', '%', 1, { '%': percent }) }, // *
  { id: `${HK}LeanBodyMass`, live: ['lean_body_mass'], q: value('Magermasse', 'kg', 1, KG) }, // *
  { id: `${HK}HeartRate`, live: ['heart_rate'], q: value('Puls (Tagesmittel)', 'Schläge/min', 0, PER_MIN) },
  { id: `${HK}OxygenSaturation`, live: ['blood_oxygen_saturation'], q: value('Sauerstoff im Blut', '%', 1, { '%': percent }) }, // *
  { id: `${HK}BloodGlucose`, live: ['blood_glucose'], q: value('Blutzucker (Messgerät)', 'mmol/l', 1, { 'mg/dL': MGDL, 'mmol/L': 1, 'mmol<180.1558800000541>/L': 1 }) },
  { id: `${HK}RespiratoryRate`, live: ['respiratory_rate'], q: value('Atemfrequenz', 'pro min', 1, PER_MIN) }, // *
  { id: `${HK}BodyTemperature`, live: ['body_temperature'], q: value('Körpertemperatur', '°C', 1, { degC: 1, '°C': 1, degF: (v) => (v - 32) / 1.8, '°F': (v) => (v - 32) / 1.8 }) }, // *
  { id: `${HK}DistanceWalkingRunning`, live: ['walking_running_distance'], q: value('Strecke zu Fuss', 'km', 2, KM, 'sum') }, // *
  { id: `${HK}BasalEnergyBurned`, live: ['basal_energy_burned'], q: value('Ruheenergie', 'kcal', 0, KCAL, 'sum') }, // *
  { id: `${HK}DietaryWater`, live: ['dietary_water'], q: value('Wasser', 'l', 2, { L: 1, l: 1, mL: 0.001, ml: 0.001, 'fl_oz_us': 0.0295735, 'fl oz': 0.0295735 }, 'food') }, // *
  { id: `${HK}BloodPressureSystolic`, live: [], q: SYSTOLIC },
  { id: `${HK}BloodPressureDiastolic`, live: [], q: DIASTOLIC },
];
export const BODY_PARAMETERS = new Set([...BODY.map((b) => b.q.parameter), ...SLEEP_STAGES.map(([, q]) => q.parameter)]);

// factor ist eine Zahl oder, wo malnehmen nicht reicht, eine Funktion. NaN bei unbekannter Einheit.
export const convert = (v, factor) => (typeof factor === 'function' ? factor(v) : v * (factor ?? NaN));
