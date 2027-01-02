import './test-key.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PORT = 4085;
const URL_ = `http://localhost:${PORT}`;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gp-tempo-'));
process.env.DB_PATH = path.join(dir, 't.db');
const { db, asPerson, OWNER } = await import('../src/db.js');
const { buildSummary, buildCorrelations } = await import('../src/analysis.js');
const { addVitals } = await import('../src/trends.js');
test.after(() => { db.close(); fs.rmSync(dir, { recursive: true, force: true }); });

test('Werte eines Befunds kommen über einen Index, auch in der Befundliste', () => asPerson(OWNER, () => {
  const plan = db.prepare('EXPLAIN QUERY PLAN SELECT (SELECT COUNT(*) FROM measurements m WHERE m.document_id = documents.id) FROM documents').all();
  assert.match(plan.map((p) => p.detail).join('\n'), /idx_meas_document/);
}));

test('Labor gegen Apple: Mittel vom Labortag und den 7 Tagen davor', () => asPerson(OWNER, () => {
  const add = db.prepare('INSERT INTO main.measurements (measured_on, parameter, value, unit, source, person_id) VALUES (?, ?, ?, ?, ?, person())');
  const day = (n) => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);
  // Der Laborwert folgt genau dem Schlafmittel, der Ausreisser am 8. Tag davor darf nicht zählen
  [[10, 6], [20, 7], [30, 8], [40, 6.5], [50, 7.5]].forEach(([n, v]) => {
    add.run(day(n), 'Testwert', v * 10, 'U/l', 'lab');
    add.run(day(n), 'Schlaf', v, 'h', 'apple');
    add.run(day(n + 7), 'Schlaf', v, 'h', 'apple');
    add.run(day(n + 8), 'Schlaf', 20 - v * 2, 'h', 'apple');
  });
  const [k] = buildSummary().korrelationen;
  assert.deepEqual([k.laborwert, k.apple, k.paare, k.korrelation], ['Testwert', 'Schlaf', 5, 1]);
  assert.equal(buildCorrelations().labor.length, 1);
  const short = buildSummary({ correlations: false });
  assert.deepEqual(short.korrelationen, []);
  assert.equal(short.laborwerte.length, 1);
}));

test('Viele Vitalwerte: richtig sortiert, die übergebene Reihe bleibt unverändert', () => {
  const series = [{ parameter: 'Blutdruck', unit: 'mmHg', points: [{ day: '2026-01-02', value: 1 }] }];
  const out = addVitals(series, [{ name: 'Blutdruck', unit: 'mmHg', at: '2026-01-03T08:00', value: 2 }, { name: 'Blutdruck', unit: 'mmHg', at: '2026-01-01T08:00', value: 3 }]);
  assert.deepEqual(out[0].points.map((p) => p.value), [3, 1, 2]);
  assert.equal(series[0].points.length, 1);
});

test('Grosse Antworten kommen komprimiert', async (t) => {
  const srvDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gp-tempo-srv-'));
  const srv = spawn(process.execPath, ['--import', './test/agreed.mjs', 'src/server.js'], {
    env: {
      PATH: process.env.PATH, DB_PATH: path.join(srvDir, 't.db'), SCAN_DIR: path.join(srvDir, 'scans'), PORT: String(PORT),
      APP_USER: 'test', APP_PASSWORD: 'erstes-passwort', APP_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64'),
    },
    stdio: 'ignore',
  });
  t.after(() => { srv.kill(); fs.rmSync(srvDir, { recursive: true, force: true }); });
  for (let i = 0; i < 300; i++) { try { await fetch(`${URL_}/healthz`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
  const r = await fetch(`${URL_}/chronologie.html`, { headers: { 'accept-encoding': 'gzip' } });
  assert.equal(r.headers.get('content-encoding'), 'gzip');
  assert.match(await r.text(), /Zusammenfassung/);
});
