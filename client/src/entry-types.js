// Was sich auf der Seite «Hinzufügen» erfassen lässt. Die Grenzen prüft der Server (src/entries.js).
import {
  Coffee, Utensils, Soup, Apple, Weight, Droplet, Gauge, HeartPulse,
  Wind, Frown, Brain, BatteryLow, Orbit, Zap, Flame, Hourglass, Droplets, PenLine,
} from 'lucide-react';

export const MEALS = [['Frühstück', Coffee], ['Mittag', Utensils], ['Abend', Soup], ['Snack', Apple]];

export const VITALS = [
  { name: 'Gewicht', icon: Weight, units: ['kg', 'lbs'], example: { kg: '70', lbs: '150' } },
  { name: 'Blutzucker', icon: Droplet, units: ['mmol/l', 'mg/dl'], example: { 'mmol/l': '5,5', 'mg/dl': '100' }, contexts: ['nüchtern', 'nach dem Essen'] },
  { name: 'Blutdruck', icon: Gauge, units: ['mmHg'], example: { mmHg: '120' }, example2: '80', pair: ['Oberer Wert', 'Unterer Wert'] },
  { name: 'Herzfrequenz', icon: HeartPulse, units: ['Schläge/min'], example: { 'Schläge/min': '60' } },
];

export const KG_PER_LB = 0.45359237;

export const SYMPTOMS = [
  ['Blähbauch', Wind], ['Übelkeit', Frown], ['Kopfschmerzen', Brain], ['Müdigkeit', BatteryLow],
  ['Schwindel', Orbit], ['Bauchschmerzen', Zap], ['Sodbrennen', Flame], ['Verstopfung', Hourglass], ['Durchfall', Droplets],
];
export const OTHER = PenLine;
export const STRENGTH = [[1, 'leicht'], [2, 'mittel'], [3, 'stark']];
export const DURATIONS = ['unter 1 Stunde', 'einige Stunden', '1 Tag', 'mehrere Tage'];

export const iconOf = (e) => {
  if (e.kind === 'vital') return VITALS.find((v) => v.name === e.name)?.icon || OTHER;
  return (e.kind === 'mahlzeit' ? MEALS : SYMPTOMS).find(([n]) => n === e.name)?.[1] || OTHER;
};

const fmt = (n) => Number(n).toLocaleString('de-CH', { maximumFractionDigits: 2 });
export function valueText(e) {
  if (e.kind === 'symptom') return [STRENGTH.find(([n]) => n === e.value)?.[1], e.duration].filter(Boolean).join(', ');
  if (e.kind === 'mahlzeit') return '';
  return `${fmt(e.value)}${e.value2 == null ? '' : `/${fmt(e.value2)}`} ${e.unit}${e.context ? `, ${e.context}` : ''}`;
}

// Uhrzeit vor Ort als JJJJ-MM-TTThh:mm, passend für datetime-local
export function localNow() {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}
