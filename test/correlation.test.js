import test from 'node:test';
import assert from 'node:assert/strict';
import { dailyCorrelations } from '../src/correlation.js';

// Alle Werte sind erfunden. Fester Startwert, damit die Tests immer gleich laufen.
function random(seed) {
  let s = seed;
  const u = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return () => Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u());
}
const day = (i) => new Date(Date.UTC(2024, 0, 1) + i * 86400000).toISOString().slice(0, 10);
const rows = (parameter, values, unit = null) => values.map((value, i) => ({ day: day(i), parameter, value, unit }));
const series = (n, f) => Array.from({ length: n }, (_, i) => f(i));

test('findet Schlaf und HRV am gleichen Tag, mit Tagen, Belastbarkeit und Satz', () => {
  const g = random(1);
  const sleep = series(200, () => 7 + g());
  const r = dailyCorrelations([...rows('Schlaf', sleep), ...rows('HRV', sleep.map((s) => 45 + 5 * (s - 7) + 3 * g()))]);
  const [f] = r.found;
  assert.equal(r.found.length, 1);
  assert.deepEqual([f.a, f.b, f.lag, f.days, f.strength, f.reliability], ['Schlaf', 'HRV', 0, 199, 'stark', 'hoch']);
  assert.match(f.text, /^Nach Nächten mit mehr Schlaf lag deine HRV im Schnitt \d+\.\d ms höher\.$/);
  assert.equal(r.to, day(198), 'der letzte, unvollständige Tag zählt nicht');
});

test('erkennt den Versatz um einen Tag und die Richtung', () => {
  const g = random(2);
  const steps = series(200, () => 8000 + 2500 * g());
  const r = dailyCorrelations([...rows('Schritte', steps), ...rows('Ruhepuls', steps.map((_, i) => 58 - (i ? (steps[i - 1] - 8000) / 1000 : 0) + g()))]);
  assert.equal(r.found[0].lag, 1);
  assert.ok(r.found[0].r < 0);
  assert.match(r.found[0].text, /^Nach Tagen mit mehr Schritten lag dein Ruhepuls am Folgetag .* tiefer\.$/);
});

test('zwei langsame Trends gelten nicht als Zusammenhang', () => {
  const g = random(3);
  const r = dailyCorrelations([...rows('Gewicht', series(300, (i) => 90 - i / 30 + 0.3 * g())), ...rows('HRV', series(300, (i) => 40 + i / 15 + 3 * g()))]);
  assert.equal(r.found.length, 0);
  assert.equal(r.none.length, 1);
});

test('unabhängige Werte: höchstens vereinzelt Zufallstreffer, auch wenn sich Tage ähneln', () => {
  const g = random(4);
  let hits = 0;
  for (let k = 0; k < 60; k++) {
    const all = ['Schlaf', 'Schritte', 'Aktive Energie', 'Gewicht', 'Ruhepuls', 'HRV'].flatMap((p) => {
      let v = 0;
      return rows(p, series(200, () => (v = 0.6 * v + g())));
    });
    if (dailyCorrelations(all).found.length) hits++;
  }
  assert.ok(hits <= 7, `${hits} von 60 Durchläufen mit Zufallstreffer`);
});

test('zu wenige Tage, gleichbleibende Werte und leere Daten ergeben keine Aussage', () => {
  const g = random(5);
  const few = dailyCorrelations([...rows('Schlaf', series(20, g)), ...rows('HRV', series(20, g))]);
  assert.deepEqual(few.too_few, [{ a: 'Schlaf', b: 'HRV', days: 19 }]);
  const flat = dailyCorrelations([...rows('Schlaf', series(60, () => 7)), ...rows('HRV', series(60, g))]);
  assert.equal(flat.found.length + flat.too_few.length, 0);
  assert.equal(flat.none.length, 1);
  assert.equal(dailyCorrelations([]).from, null);
});

test('Schritte und aktive Energie werden nicht verglichen', () => {
  const s = series(100, (i) => 5000 + (i * 7919) % 6000);
  const r = dailyCorrelations([...rows('Schritte', s), ...rows('Aktive Energie', s.map((v) => v / 20), 'kJ')]);
  assert.equal(r.tests, 0);
});

test('Ernährung: Zusammenhang am Folgetag, Bereich um r, keine Vergleiche der Nährwerte untereinander', () => {
  const g = random(6);
  const kcal = series(200, () => 2200 + 300 * g());
  const r = dailyCorrelations([
    ...rows('Energie (Ernährung)', kcal, 'kcal'), ...rows('Fett (Ernährung)', kcal.map((v) => v / 30), 'g'),
    ...rows('Ruhepuls', kcal.map((_, i) => 58 + (i ? (kcal[i - 1] - 2200) / 150 : 0) + g())),
  ]);
  const f = r.found.find((x) => x.a === 'Energie (Ernährung)');
  assert.equal(f.lag, 1);
  assert.match(f.text, /^Nach Tagen mit höherer Energieaufnahme lag dein Ruhepuls am Folgetag im Schnitt \d+\.\d Schläge\/min höher\.$/);
  assert.ok(f.range[0] > 0 && f.range[0] < f.r && f.r < f.range[1] && f.range[1] < 1);
  assert.ok(![...r.found, ...r.none].some((p) => p.a.includes('Ernährung') && p.b.includes('Ernährung')));
});

test('Ernährungswerte ändern nichts an den übrigen Ergebnissen', () => {
  const g = random(7);
  const sleep = series(120, () => 7 + g());
  const base = [...rows('Schlaf', sleep), ...rows('HRV', sleep.map((s) => 45 + 2 * (s - 7) + 5 * g()))];
  const food = ['Energie', 'Eiweiss', 'Kohlenhydrate', 'Zucker', 'Ballaststoffe', 'Fett'].flatMap((n) => rows(`${n} (Ernährung)`, series(120, () => 100 + 10 * g()), 'g'));
  const pick = (d) => [...d.found, ...d.none].find((p) => p.a === 'Schlaf' && p.b === 'HRV');
  assert.deepEqual(pick(dailyCorrelations([...base, ...food])), pick(dailyCorrelations(base)));
});
