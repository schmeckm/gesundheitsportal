import fs from 'node:fs';
import { StringDecoder } from 'node:string_decoder';
import yauzl from 'yauzl';
import { NUTRITION } from './nutrition.js';
import { FITNESS } from './fitness.js';
import { BODY, convert } from './body-values.js';

// Export der Health-App ("Alle Gesundheitsdaten exportieren") zu Tageswerten zusammenfassen.
// Die XML kann mehrere GB gross sein. Sie wird deshalb am Stück durchgelesen und nie ganz geladen.
// Eigener Leser statt XML-Paket: Apples Datei enthält eine teils fehlerhafte DTD, an der strenge Parser scheitern.

export class AppleHealthError extends Error {}

const HOUR = 3600000;
const DAY = 24 * HOUR;
const MAX_XML_BYTES = 20 * 1024 ** 3;
const MAX_TAG = 1024 * 1024;

const KG = { kg: 1, g: 0.001, lb: 0.45359237, st: 6.35029318, oz: 0.028349523125 };
const KCAL = { kcal: 1, Cal: 1, kJ: 1 / 4.184, cal: 0.001, J: 1 / 4184 };

// mode "mean": Mittel aller Messungen des Tages.
// mode "sum": Tagessumme. Pro Stunde zählt nur die Quelle mit dem höchsten Wert, weil iPhone und Watch dasselbe mehrfach melden.
// mode "food": Tagessumme aller Einträge. Schreiben mehrere Apps, zählt pro Tag nur die mit der höchsten Summe.
export const QUANTITIES = {
  HKQuantityTypeIdentifierBloodPressureSystolic: { parameter: 'Blutdruck systolisch', unit: 'mmHg', mode: 'mean', digits: 0, factors: { mmHg: 1 } },
  HKQuantityTypeIdentifierBloodPressureDiastolic: { parameter: 'Blutdruck diastolisch', unit: 'mmHg', mode: 'mean', digits: 0, factors: { mmHg: 1 } },
  HKQuantityTypeIdentifierRestingHeartRate: { parameter: 'Ruhepuls', unit: 'Schläge/min', mode: 'mean', digits: 0, factors: { 'count/min': 1, bpm: 1 } },
  HKQuantityTypeIdentifierHeartRateVariabilitySDNN: { parameter: 'HRV', unit: 'ms', mode: 'mean', digits: 1, factors: { ms: 1, s: 1000 } },
  HKQuantityTypeIdentifierBodyMass: { parameter: 'Gewicht', unit: 'kg', mode: 'mean', digits: 1, factors: KG },
  HKQuantityTypeIdentifierStepCount: { parameter: 'Schritte', unit: 'Schritte', mode: 'sum', digits: 0, factors: { count: 1, steps: 1 } },
  HKQuantityTypeIdentifierActiveEnergyBurned: { parameter: 'Aktive Energie', unit: 'kcal', mode: 'sum', digits: 0, factors: KCAL },
  ...Object.fromEntries([...FITNESS, ...NUTRITION, ...BODY].map((n) => [n.id, n.q])),
};
const SLEEP = 'HKCategoryTypeIdentifierSleepAnalysis';
const ASLEEP = 'HKCategoryValueSleepAnalysisAsleep'; // auch AsleepCore, AsleepDeep, AsleepREM, AsleepUnspecified

const DATE = /^(\d{4})-(\d\d)-(\d\d) (\d\d):(\d\d):(\d\d) ([+-])(\d\d):?(\d\d)$/;

// local: Uhrzeit vor Ort, als wäre sie UTC (für Tag und Stunde). abs: tatsächlicher Zeitpunkt (für Dauern).
function parseDate(s) {
  const m = DATE.exec(s || '');
  if (!m) return null;
  const local = Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
  const offset = (m[7] === '-' ? -1 : 1) * (m[8] * 60 + +m[9]) * 60000;
  return { local, abs: local - offset };
}

const dayOf = (ms) => new Date(ms).toISOString().slice(0, 10);

// Gesamtdauer überlappender Abschnitte, doppelte Zeiten zählen einmal
function unionMs(list) {
  list.sort((a, b) => a[0] - b[0]);
  let total = 0;
  let end = -Infinity;
  for (const [from, to] of list) {
    if (to <= end) continue;
    total += to - Math.max(from, end);
    end = to;
  }
  return total;
}

export function createAggregator() {
  const means = new Map(); // Parameter -> Map(Tag -> [Summe, Anzahl])
  const sums = new Map(); // Parameter -> Map(Stunde -> Map(Quelle -> Summe))
  const foods = new Map(); // Parameter -> Map(Tag -> Map(Quelle -> Summe))
  const nights = new Map(); // Tag -> Map(Quelle -> { stages, list })
  let ignored = 0;

  const child = (map, key, make) => {
    let v = map.get(key);
    if (v === undefined) map.set(key, v = make());
    return v;
  };

  function add(r) {
    const start = parseDate(r.startDate);
    const end = parseDate(r.endDate) || start;
    if (!start) { ignored++; return; }
    const duration = Math.max(0, end.abs - start.abs);
    const source = r.sourceName || '';

    if (r.type === SLEEP) {
      if (!r.value?.startsWith(ASLEEP) || !duration) return; // "Im Bett" und "Wach" sind kein Schlaf
      if (duration > DAY) { ignored++; return; }
      // Eine Nacht reicht von 18 Uhr bis 18 Uhr und gehört zum Tag des Aufwachens
      const night = child(nights, dayOf(start.local + 6 * HOUR), () => new Map());
      const s = child(night, source, () => ({ stages: false, list: [] }));
      s.list.push([start.abs, start.abs + duration]);
      if (/(Core|Deep|REM)$/.test(r.value)) s.stages = true;
      return;
    }

    const q = QUANTITIES[r.type];
    const factor = q.factors[r.unit];
    const value = r.value ? convert(Number(r.value), factor) : NaN;
    if (!Number.isFinite(value) || value < 0) { ignored++; return; }

    if (q.mode === 'mean') {
      const m = child(child(means, q, () => new Map()), dayOf(start.local), () => [0, 0]);
      m[0] += value;
      m[1]++;
      return;
    }
    if (q.mode === 'food') {
      const bySource = child(child(foods, q, () => new Map()), dayOf(start.local), () => new Map());
      bySource.set(source, (bySource.get(source) || 0) + value);
      return;
    }
    const hours = child(sums, q, () => new Map());
    const put = (hour, v) => {
      const bySource = child(hours, hour, () => new Map());
      bySource.set(source, (bySource.get(source) || 0) + v);
    };
    const first = Math.floor(start.local / HOUR);
    if (!duration || duration > DAY) return put(first, value);
    // Messungen über eine volle Stunde oder Mitternacht hinweg anteilig aufteilen
    const stop = start.local + duration;
    for (let h = first; h * HOUR < stop; h++) {
      const part = Math.min(stop, (h + 1) * HOUR) - Math.max(start.local, h * HOUR);
      put(h, (value * part) / duration);
    }
  }

  function result() {
    const rows = [];
    const push = (day, q, value) => {
      const f = 10 ** q.digits;
      rows.push({ day, parameter: q.parameter, value: Math.round(value * f) / f, unit: q.unit });
    };
    for (const [q, days] of means) for (const [day, [sum, n]] of days) push(day, q, sum / n);
    for (const [q, hours] of sums) {
      const days = new Map();
      for (const [h, bySource] of hours) {
        const day = dayOf(h * HOUR);
        days.set(day, (days.get(day) || 0) + Math.max(...bySource.values()));
      }
      for (const [day, v] of days) push(day, q, v);
    }
    for (const [q, days] of foods) {
      for (const [day, bySource] of days) {
        const best = Math.max(...bySource.values());
        if (best > 0) push(day, q, best); // 0 heisst: nichts eingetragen
      }
    }
    // Schlaf: eine Quelle pro Nacht. Quellen mit Schlafphasen (Watch) gehen vor, sonst die längste.
    for (const [day, bySource] of nights) {
      const best = [...bySource.values()]
        .map((s) => ({ stages: s.stages, ms: unionMs(s.list) }))
        .sort((a, b) => b.stages - a.stages || b.ms - a.ms)[0];
      push(day, { parameter: 'Schlaf', unit: 'h', digits: 2 }, best.ms / HOUR);
    }
    return { rows, ignored };
  }

  return { add, result };
}

const ENTITIES = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };
const unescape = (s) => (s.includes('&') ? s.replace(/&(lt|gt|amp|quot|apos);/g, (_, e) => ENTITIES[e]) : s);
// Apple führt die Einträge einer Mahlzeit doppelt auf: einmal innerhalb von <Correlation> und einmal ausserhalb.
// Es zählen nur die ausserhalb.
const NEXT = /<(?:Record |Correlation |\/Correlation>|Me )/g;
const NEXT_MAX = '</Correlation>'.length;
const TAG = /<(?:Record|Correlation|Me)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/y;
const ATTR = /([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
const TYPE = /\stype\s*=\s*["']([^"']*)["']/;

class NotHealthData extends AppleHealthError {
  constructor() { super('Das ist kein Export der Health-App.'); }
}

// Angaben aus dem Health-Profil. Sie stehen im Element <Me>, die Grösse als normale Messung. Ein Profilbild enthält der Export nicht.
const HEIGHT = 'HKQuantityTypeIdentifierHeight';
const CM = { cm: 1, m: 100, ft: 30.48, in: 2.54 };
const SEX = { HKBiologicalSexFemale: 'weiblich', HKBiologicalSexMale: 'männlich', HKBiologicalSexOther: 'divers' };
function profileFrom(me, height) {
  const blood = /^HKBloodType(AB|A|B|O)(Positive|Negative)$/.exec(me.HKCharacteristicTypeIdentifierBloodType);
  return {
    height_cm: height ? String(Math.round(height.cm * 10) / 10) : undefined,
    birth_date: me.HKCharacteristicTypeIdentifierDateOfBirth,
    sex: SEX[me.HKCharacteristicTypeIdentifierBiologicalSex],
    blood_type: blood ? `${blood[1] === 'O' ? '0' : blood[1]}${blood[2] === 'Positive' ? '+' : '-'}` : undefined,
  };
}

const attributes = (text) => Object.fromEntries([...text.matchAll(ATTR)].map((a) => [a[1], unescape(a[2] ?? a[3])]));

// Liest das Profil und alle Record-Einträge der gewünschten Typen aus dem XML-Strom
async function readRecords(stream, onRecord, onMe) {
  const decoder = new StringDecoder('utf8');
  let buf = '';
  let seen = 0;
  let isHealth = false;
  let inMeal = false;
  let tail = '';

  for await (const chunk of stream) {
    const text = decoder.write(chunk);
    buf += text;
    tail = (tail + text).slice(-200);
    seen += chunk.length;
    if (seen > MAX_XML_BYTES) throw new AppleHealthError('Der Export ist zu gross.');
    if (!isHealth) {
      if (buf.includes('HealthData')) isHealth = true;
      else if (seen > 256 * 1024) throw new NotHealthData();
      else continue;
    }

    let pos = 0;
    for (;;) {
      NEXT.lastIndex = pos;
      const next = NEXT.exec(buf);
      if (!next) { pos = Math.max(pos, buf.length - NEXT_MAX + 1); break; }
      const at = next.index;
      if (next[0][1] === '/') { inMeal = false; pos = NEXT.lastIndex; continue; }
      TAG.lastIndex = at;
      const m = TAG.exec(buf);
      if (!m) {
        if (buf.length - at > MAX_TAG) throw new AppleHealthError('Die Export-Datei ist beschädigt.');
        pos = at; // Eintrag ist noch nicht vollständig da
        break;
      }
      pos = TAG.lastIndex;
      if (next[0][1] === 'M') { onMe(attributes(m[1])); continue; }
      if (next[0][1] === 'C') { inMeal = !m[2]; continue; }
      if (inMeal) continue;
      const type = TYPE.exec(m[1])?.[1];
      if (type !== SLEEP && type !== HEIGHT && !Object.hasOwn(QUANTITIES, type)) continue;
      onRecord(attributes(m[1]));
    }
    buf = buf.slice(pos);
  }
  if (!isHealth) throw new NotHealthData();
  if (!/<\/HealthData>\s*$/.test(tail)) {
    throw new AppleHealthError('Die Export-Datei ist unvollständig. Bitte auf dem iPhone neu exportieren.');
  }
}

async function aggregate(stream) {
  const agg = createAggregator();
  let me = {};
  let height = null; // die neuste Messung
  await readRecords(stream, (r) => {
    if (r.type !== HEIGHT) return agg.add(r);
    const at = parseDate(r.startDate)?.abs;
    const cm = Number(r.value) * CM[r.unit];
    if (at !== undefined && cm > 0 && (!height || at >= height.at)) height = { at, cm };
  }, (found) => { me = found; });
  return { ...agg.result(), profile: profileFrom(me, height) };
}

// file: Pfad zur Zip aus der Health-App oder zur entpackten XML
export async function readExport(file) {
  const fd = await fs.promises.open(file);
  const head = Buffer.alloc(4);
  try { await fd.read(head, 0, 4, 0); } finally { await fd.close(); }
  if (head.toString('latin1') !== 'PK\x03\x04') return aggregate(fs.createReadStream(file, { highWaterMark: 1024 * 1024 }));

  let zip;
  try {
    zip = await yauzl.openPromise(file, { autoClose: false, lazyEntries: true });
    // Der Dateiname hängt von der Sprache des iPhones ab, deshalb entscheidet der Inhalt
    for await (const entry of zip.eachEntry()) {
      if (!/\.xml$/i.test(entry.fileName)) continue;
      try {
        return await aggregate(await zip.openReadStreamPromise(entry));
      } catch (err) {
        if (!(err instanceof NotHealthData)) throw err; // z. B. export_cda.xml
      }
    }
  } catch (err) {
    if (err instanceof AppleHealthError) throw err;
    throw new AppleHealthError('Die Zip-Datei ist beschädigt oder unvollständig. Bitte auf dem iPhone neu exportieren.', { cause: err });
  } finally {
    zip?.close();
  }
  throw new AppleHealthError('In der Zip-Datei ist kein Export der Health-App.');
}
