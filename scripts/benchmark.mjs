// Misst Arbeitsspeicher, Zeiten und Speicherplatz mit erfundenen Daten. Aufruf: node scripts/benchmark.mjs 30|365|1825
// Gemessen wird der Server-Prozess auf diesem Rechner, nicht beim Anbieter.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';

const days = Number(process.argv[2] || 365);
const PORT = 4150 + (days % 97);
const url = `http://127.0.0.1:${PORT}`;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gp-messen-'));
const env = { PATH: process.env.PATH, NODE_OPTIONS: '--max-old-space-size=384', DB_PATH: path.join(dir, 'health.db'), SCAN_DIR: path.join(dir, 'scans'), PORT: String(PORT), APP_USER: 'test', APP_PASSWORD: 'erfundenes-passwort' };
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });
const out = { tage: days };
let srv;
const boot = async (name) => {
  const t = performance.now();
  srv = spawn(process.execPath, ['--import', './src/boot.js', '--import', './test/agreed.mjs', 'src/server.js'], { env, stdio: ['ignore', 'ignore', 'inherit'] });
  for (;;) { try { if ((await fetch(`${url}/readyz`)).ok) break; } catch { await sleep(10); } }
  out[name] = `${Math.round(performance.now() - t)} ms`;
};
const proc = (k) => Math.round(Number(fs.readFileSync(`/proc/${srv.pid}/status`, 'utf8').match(new RegExp(`${k}:\\s+(\\d+)`))[1]) / 1024);
const cpu = () => { const f = fs.readFileSync(`/proc/${srv.pid}/stat`, 'utf8').split(' '); return (Number(f[13]) + Number(f[14])) * 10; };
let cookie = '';
const call = async (method, p, body, headers = {}) => {
  const r = await fetch(url + p, { method, headers: { cookie, 'content-type': 'application/json', ...headers }, body: body && JSON.stringify(body) });
  const data = Buffer.from(await r.arrayBuffer());
  if (!r.ok) throw new Error(`${p}: ${r.status} ${data.toString().slice(0, 200)}`);
  if (p === '/api/login') cookie = r.headers.get('set-cookie').split(';')[0];
  return data;
};
const time = async (name, fn, n = 1) => {
  const list = [];
  for (let i = 0; i < n; i++) { const t = performance.now(); await fn(); list.push(performance.now() - t); }
  out[name] = `${Math.round(list.sort((a, b) => a - b)[Math.floor(n / 2)])} ms, danach ${proc('VmRSS')} MB`;
};

try {
  await boot('start_leer');
  await sleep(3000);
  out.leerlauf_mb = proc('VmRSS');
  const c0 = cpu();
  await sleep(10000);
  out.leerlauf_cpu = `${cpu() - c0} ms in 10 s`;
  await time('anmelden', () => call('POST', '/api/login', { username: 'test', password: 'erfundenes-passwort' }), 3);

  // Erfundene Tageswerte für alle Messwerte, die Health Auto Export täglich liefern kann
  const names = [['weight_body_mass', 'kg', 72], ['body_fat_percentage', '%', 22], ['resting_heart_rate', 'count/min', 58], ['heart_rate_variability', 'ms', 45], ['blood_oxygen_saturation', '%', 97], ['step_count', 'count', 8000],
    ['walking_running_distance', 'km', 6], ['active_energy', 'kcal', 500], ['basal_energy_burned', 'kcal', 1600], ['respiratory_rate', 'count/min', 14], ['vo2_max', 'ml/(kg·min)', 41], ['apple_exercise_time', 'min', 30], ['dietary_water', 'L', 2],
    ['dietary_energy', 'kcal', 2100], ['protein', 'g', 90], ['carbohydrates', 'g', 220], ['dietary_sugar', 'g', 50], ['fiber', 'g', 30], ['total_fat', 'g', 70]];
  const day = (i) => new Date(Date.now() - i * 864e5).toISOString().slice(0, 10);
  const batch = (from, to) => {
    const list = Array.from({ length: to - from }, (_, i) => from + i);
    return { data: { metrics: [
      ...names.map(([name, units, v]) => ({ name, units, data: list.map((i) => ({ date: `${day(i)} 00:00:00 +0100`, qty: v * (1 + 0.1 * Math.sin(i * 1.7)), source: 'Messung' })) })),
      { name: 'sleep_analysis', units: 'hr', data: list.map((i) => ({ date: `${day(i)} 00:00:00 +0100`, totalSleep: 7 + Math.sin(i), deep: 1.1, rem: 1.7, core: 4.2 })) },
      { name: 'blood_pressure', units: 'mmHg', data: list.map((i) => ({ date: `${day(i)} 00:00:00 +0100`, systolic: 120 + (i % 9), diastolic: 78 + (i % 5) })) },
      { name: 'heart_rate', units: 'count/min', data: list.map((i) => ({ date: `${day(i)} 00:00:00 +0100`, Min: 48, Avg: 70, Max: 140 })) },
    ] } };
  };
  const { token } = JSON.parse(await call('POST', '/api/import/devices', { name: 'Messung' }));
  const send = (a, b) => call('POST', '/api/v1/import/health-auto-export', batch(a, b), { authorization: `Bearer ${token}` });
  await time('historie_importieren', async () => { for (let i = 0; i < days; i += 365) await send(i, Math.min(days, i + 365)); });
  await time('sieben_tage_importieren', () => send(0, 7), 5);
  // Dazu zwei Laborwerte pro Monat, damit die Auswertungen etwas zu rechnen haben
  const db = new Database(env.DB_PATH);
  const lab = db.prepare("INSERT INTO measurements (measured_on, parameter, value, unit, source, person_id) VALUES (?, ?, ?, ?, 'manuell', 1)");
  for (let i = 0; i < days; i += 30) for (const [parameter, unit] of [['TSH', 'mU/l'], ['Ferritin', 'µg/l']]) lab.run(day(i), parameter, 2 + (i % 7) / 10, unit);
  db.close();
  await time('uebersicht_laden', () => Promise.all(['/api/me', '/api/overview', '/api/documents', '/api/trends', '/api/todo', '/api/reminders', '/api/goals'].map((p) => call('GET', p).catch((e) => { if (!/404/.test(e.message)) throw e; }))), 5);
  await time('bericht', () => call('GET', '/api/chronology'), 3);
  let file;
  await time('backup', async () => { file = await call('POST', '/api/admin/backup/create', { passphrase: 'erfundenes Backup-Passwort', password: 'erfundenes-passwort' }); });
  out.backup_mb = (file.length / 1048576).toFixed(1);
  out.datenbank_mb = (['', '-wal'].reduce((n, x) => n + (fs.existsSync(env.DB_PATH + x) ? fs.statSync(env.DB_PATH + x).size : 0), 0) / 1048576).toFixed(1);
  await sleep(5000);
  out.nachher_mb = proc('VmRSS');
  out.hoechststand_mb = proc('VmHWM');
  const fd = new FormData();
  fd.append('password', 'erfundenes-passwort'); fd.append('passphrase', 'erfundenes Backup-Passwort'); fd.append('file', new Blob([file]), 'x.backup');
  const gone = new Promise((r) => { srv.once('exit', r); });
  const t = performance.now();
  const r = await fetch(`${url}/api/admin/backup/restore`, { method: 'POST', headers: { cookie }, body: fd });
  if (!r.ok) throw new Error(await r.text());
  out.zurueckholen = `${Math.round(performance.now() - t)} ms`;
  await gone;
  await boot('start_mit_daten');
  console.log(JSON.stringify(out, null, 1));
} finally {
  srv?.kill();
  fs.rmSync(dir, { recursive: true, force: true });
}
