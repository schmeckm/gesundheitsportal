import { valueKey } from './names.js';
import { isDay } from './trends.js';

const labels = new Map([
  ['TSH', 'TSH'], ['fT3', 'fT3'], ['fT4', 'fT4'],
  ['TPO-Antikörper', 'TPO-AK'], ['Thyreoglobulin-Antikörper', 'Tg-AK'],
]);

export function validSelection(keys) {
  return Array.isArray(keys) && keys.length <= 8 && new Set(keys).size === keys.length &&
    keys.every(k => typeof k === 'string' && k.length > 0 && k.length <= 512);
}

// Originalwerte je Befund beibehalten. Keine Dosis aus früheren Tagen fortschreiben.
export const isThyroxine = name => /\b(?:l[- ]?thyroxin|levothyroxin|euthyrox|eltroxin|tirosint|l[- ]?thyrox)(?:e|um)?\b/i.test(name);

export function thyroidHistory(labs, intakes, checkins, symptoms) {
  const days = new Map();
  function day(key) {
    if (!isDay(key)) return null;
    if (!days.has(key)) days.set(key, { day: key, labs: [], intakes: [], symptoms: [] });
    return days.get(key);
  }
  for (const r of labs) {
    const label = labels.get(valueKey(r.parameter));
    if (!label || (r.value == null && !r.value_text)) continue;
    day(r.measured_on)?.labs.push({ ...r, label });
  }
  const local = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Zurich', dateStyle: 'short', timeStyle: 'short' });
  const previous = new Map();
  for (const r of [...intakes].sort((a,b) => Date.parse(a.taken_at) - Date.parse(b.taken_at))) {
    if (!isThyroxine(r.medication)) continue;
    const date = new Date(r.taken_at);
    if (!Number.isFinite(+date)) continue;
    const stamp = /(?:Z|[+-]\d\d:?\d\d)$/i.test(r.taken_at) ? local.format(date) : r.taken_at;
    const key = JSON.stringify([r.medication.trim().toLowerCase(), r.slot]);
    const before = previous.get(key);
    const norm = s => s.toLowerCase().replace(/\s+/g,'').replace(',', '.');
    const changed = before && r.dose && norm(before) !== norm(r.dose);
    day(stamp.slice(0, 10))?.intakes.push({ name: r.medication, dose: r.dose, time: stamp.slice(11, 16), previous: changed ? before : null });
    if (r.dose?.trim()) previous.set(key, r.dose);
  }
  for (const r of checkins) {
    const group = day(r.day);
    if (group) group.checkin = r;
  }
  for (const r of symptoms) day(r.at.slice(0, 10))?.symptoms.push(r);
  return [...days.values()].sort((a, b) => b.day.localeCompare(a.day));
}
