import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import Database from 'better-sqlite3';
import { readExport } from '../src/apple-health.js';

// Alle Werte sind erfunden.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gp-apple-'));
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));

const Q = 'HKQuantityTypeIdentifier';
const rec = (type, source, from, to, value, unit) =>
  `<Record type="${type}" sourceName="${source}" sourceVersion="1" device="&lt;&lt;HKDevice: 0x1&gt;, name:Test>" ${unit ? `unit="${unit}" ` : ''}creationDate="${to} +0100" startDate="${from} +0100" endDate="${to} +0100" value="${value}"/>\n`;
const steps = (source, from, to, n) => rec(`${Q}StepCount`, source, from, to, n, 'count');
const sleep = (source, from, to, stage) => rec('HKCategoryTypeIdentifierSleepAnalysis', source, from, to, `HKCategoryValueSleepAnalysis${stage}`);
const wrap = (body) => `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE HealthData [\n<!ELEMENT HealthData (Record*)>\n<!ELEMENT Record (MetadataEntry*)>\n]>\n<HealthData locale="de_CH">\n${body}</HealthData>\n`;

// Kleines Zip aus [Name, Inhalt], damit der Test kein weiteres Paket braucht
function zip(files) {
  const parts = [];
  const central = [];
  let offset = 0;
  for (const [name, content] of files) {
    const n = Buffer.from(name);
    const raw = Buffer.from(content);
    const data = zlib.deflateRawSync(raw);
    const h = Buffer.alloc(26);
    h.writeUInt16LE(20, 0); h.writeUInt16LE(0x800, 2); h.writeUInt16LE(8, 4);
    h.writeUInt32LE(zlib.crc32(raw), 10); h.writeUInt32LE(data.length, 14); h.writeUInt32LE(raw.length, 18); h.writeUInt16LE(n.length, 22);
    parts.push(Buffer.from('PK\x03\x04', 'latin1'), h, n, data);
    const tail = Buffer.alloc(14);
    tail.writeUInt32LE(offset, 10);
    central.push(Buffer.from('PK\x01\x02\x14\x00', 'latin1'), h, tail, n);
    offset += 30 + n.length + data.length;
  }
  const dirBuf = Buffer.concat(central);
  const end = Buffer.alloc(18);
  end.writeUInt16LE(files.length, 4); end.writeUInt16LE(files.length, 6); end.writeUInt32LE(dirBuf.length, 8); end.writeUInt32LE(offset, 12);
  return Buffer.concat([...parts, dirBuf, Buffer.from('PK\x05\x06', 'latin1'), end]);
}

async function read(content) {
  const f = path.join(dir, 'in');
  fs.writeFileSync(f, content);
  const { rows, ignored, profile } = await readExport(f);
  return { ignored, profile, get: (p, day) => rows.find((r) => r.parameter === p && r.day === day)?.value, rows };
}

test('Schritte: iPhone und Watch zählen nicht doppelt, Mitternacht wird aufgeteilt', async () => {
  const r = await read(wrap(
    steps('iPhone', '2026-03-01 10:00:00', '2026-03-01 10:10:00', 900) + steps('Watch', '2026-03-01 10:00:00', '2026-03-01 10:05:00', 600)
    + steps('Watch', '2026-03-01 10:05:00', '2026-03-01 10:10:00', 400)
    + steps('iPhone', '2026-03-01 15:00:00', '2026-03-01 15:10:00', 500) // nur iPhone dabei
    + steps('Watch', '2026-03-01 23:50:00', '2026-03-02 00:10:00', 200),
  ));
  assert.equal(r.get('Schritte', '2026-03-01'), 1000 + 500 + 100);
  assert.equal(r.get('Schritte', '2026-03-02'), 100);
});

test('Schlaf: Tag des Aufwachens, ohne Wachphasen, eine Quelle pro Nacht', async () => {
  const r = await read(wrap(
    sleep('iPhone', '2026-03-01 22:00:00', '2026-03-02 08:00:00', 'InBed') + sleep('Andere App', '2026-03-01 22:00:00', '2026-03-02 08:00:00', 'Asleep')
    + sleep('Watch', '2026-03-01 23:00:00', '2026-03-02 02:00:00', 'AsleepCore') + sleep('Watch', '2026-03-02 01:00:00', '2026-03-02 03:00:00', 'AsleepDeep')
    + sleep('Watch', '2026-03-02 03:00:00', '2026-03-02 03:30:00', 'Awake') + sleep('Watch', '2026-03-02 03:30:00', '2026-03-02 06:00:00', 'AsleepREM')
    + sleep('iPhone', '2026-03-05 22:00:00', '2026-03-06 06:00:00', 'InBed'),
  ));
  assert.equal(r.get('Schlaf', '2026-03-02'), 6.5);
  assert.equal(r.rows.length, 1);
});

test('Mittelwerte, Umrechnung der Einheiten, verschachtelte und unbrauchbare Einträge', async () => {
  const at = '2026-03-01 08:00:00';
  const hrv = rec(`${Q}HeartRateVariabilitySDNN`, 'Watch', at, at, 40, 'ms').replace('/>', '>\n<HeartRateVariabilityMetadataList><InstantaneousBeatsPerMinute bpm="60" time="08:00"/></HeartRateVariabilityMetadataList>\n</Record>');
  const r = await read(wrap(
    hrv + rec(`${Q}HeartRateVariabilitySDNN`, 'Watch', '2026-03-01 20:00:00', '2026-03-01 20:01:00', 51, 'ms')
    + rec(`${Q}BodyMass`, 'Waage', at, at, 154, 'lb') + rec(`${Q}ActiveEnergyBurned`, 'Watch', at, at, 418.4, 'kJ')
    + rec(`${Q}RestingHeartRate`, 'Watch', at, at, 58, 'count/min')
    + rec(`${Q}BodyMass`, 'Waage', at, at, 12, 'xyz') + rec(`${Q}RestingHeartRate`, 'Watch', 'kaputt', at, 58, 'count/min')
    + rec(`${Q}HeartRate`, 'Watch', at, at, 99, 'count/min'),
  ));
  assert.deepEqual(['HRV', 'Gewicht', 'Aktive Energie', 'Ruhepuls'].map((p) => r.get(p, '2026-03-01')), [45.5, 69.9, 100, 58]);
  assert.equal(r.ignored, 2);
});

test('Ernährung: Summe pro Tag, Mahlzeiten nicht doppelt, eine App pro Tag', async () => {
  const at = '2026-03-01 08:00:00';
  const eat = (type, source, time, n, unit) => rec(`${Q}Dietary${type}`, source, `2026-03-01 ${time}`, `2026-03-01 ${time}`, n, unit);
  const a = eat('EnergyConsumed', 'Yazio', '08:00:00', 400, 'kcal') + eat('Protein', 'Yazio', '08:00:00', 20, 'g');
  const meal = (inner) => `<Correlation type="HKCorrelationTypeIdentifierFood" sourceName="Yazio" startDate="${at} +0100" endDate="${at} +0100">\n<MetadataEntry key="k" value="v"/>\n${inner}</Correlation>\n`;
  const r = await read(wrap(
    meal(a) + a + '<Correlation type="leer" sourceName="Yazio"/>\n' // leere Mahlzeit darf den Rest nicht verschlucken
    + eat('EnergyConsumed', 'Yazio', '08:00:00', 400, 'kcal') // zweimal dasselbe gegessen
    + eat('EnergyConsumed', 'Yazio', '19:00:00', 2510.4, 'kJ') + eat('EnergyConsumed', 'Andere App', '12:00:00', 900, 'kcal')
    + eat('Fiber', 'Yazio', '12:00:00', 0, 'g'),
  ));
  assert.equal(r.get('Energie (Ernährung)', '2026-03-01'), 1400);
  assert.equal(r.get('Eiweiss (Ernährung)', '2026-03-01'), 20);
  assert.equal(r.rows.length, 2);
});

test('VO₂max als Mittel, Trainingsminuten als Summe ohne doppelte Geräte', async () => {
  const at = (t) => `2026-03-01 ${t}`;
  const min = (source, from, to, n) => rec(`${Q}AppleExerciseTime`, source, at(from), at(to), n, 'min');
  const r = await read(wrap(
    rec(`${Q}VO2Max`, 'Watch', at('10:00:00'), at('10:00:00'), 41.457, 'mL/min·kg') + rec(`${Q}VO2Max`, 'Watch', at('18:00:00'), at('18:00:00'), 42.1, 'mL/min·kg')
    + min('Watch', '10:00:00', '10:01:00', 1) + min('Watch', '10:01:00', '10:30:00', 29) + min('iPhone', '10:00:00', '10:20:00', 20) + min('iPhone', '15:00:00', '15:05:00', 5),
  ));
  assert.deepEqual(r.rows.map((x) => [x.day, x.parameter, x.value, x.unit]), [['2026-03-01', 'VO₂max', 41.8, 'ml/kg/min'], ['2026-03-01', 'Trainingsminuten', 35, 'min']]);
});

test('Profil: Angaben aus <Me> und die neuste Grösse, nicht gesetzte Angaben fehlen', async () => {
  const me = (birth, sex, blood) => `<ExportDate value="2026-03-02 08:00:00 +0100"/>\n<Me HKCharacteristicTypeIdentifierDateOfBirth="${birth}" HKCharacteristicTypeIdentifierBiologicalSex="HKBiologicalSex${sex}" HKCharacteristicTypeIdentifierBloodType="HKBloodType${blood}" HKCharacteristicTypeIdentifierFitzpatrickSkinType="HKFitzpatrickSkinTypeNotSet" HKCharacteristicTypeIdentifierCardioFitnessMedicationsUse="None"/>\n`;
  const height = (day, n, unit) => rec(`${Q}Height`, 'Health', `${day} 08:00:00`, `${day} 08:00:00`, n, unit);
  const walk = steps('iPhone', '2026-03-01 10:00:00', '2026-03-01 10:10:00', 900);
  const full = await read(wrap(me('1970-01-01', 'Female', 'ONegative') + height('2026-02-01', 1.71, 'm') + height('2020-02-01', 169, 'cm') + walk));
  assert.deepEqual(full.profile, { height_cm: '171', birth_date: '1970-01-01', sex: 'weiblich', blood_type: '0-' });
  assert.equal(full.rows.length, 1);
  assert.equal((await read(wrap(me('1970-01-01', 'Male', 'ABPositive') + height('2026-02-01', 6, 'ft') + walk))).profile.height_cm, '182.9');
  const none = await read(wrap(me('', 'NotSet', 'NotSet') + walk));
  assert.deepEqual(Object.values(none.profile).filter(Boolean), []);
});

test('Einträge über die Grenze eines Leseblocks gehen nicht verloren', async () => {
  let body = '';
  for (let i = 0; i < 12000; i++) body += steps('Zoës iPhone', '2026-03-01 10:00:00', '2026-03-01 10:01:00', 1); // über 3 MB
  assert.equal((await read(wrap(body))).get('Schritte', '2026-03-01'), 12000);
  assert.equal((await read(zip([['apple_health_export/Export.xml', wrap(body)]]))).get('Schritte', '2026-03-01'), 12000);
});

test('Fehler werden verständlich gemeldet', async () => {
  const ok = wrap(steps('iPhone', '2026-03-01 10:00:00', '2026-03-01 10:10:00', 900));
  await assert.rejects(read(ok.slice(0, -10)), /unvollständig/);
  await assert.rejects(read('Hallo'), /kein Export der Health-App/);
  await assert.rejects(read(zip([['a.txt', 'x']])), /kein Export der Health-App/);
  await assert.rejects(read(zip([['a.xml', ok]]).subarray(0, -30)), /beschädigt/);
});

test('Upload: Anmeldung nötig, Dateiname egal, Wiederholung ohne Doppelte, Datei wird immer gelöscht', async (t) => {
  const PORT = 3989;
  const url = `http://127.0.0.1:${PORT}`;
  const env = { PATH: process.env.PATH, DB_PATH: path.join(dir, 't.db'), SCAN_DIR: path.join(dir, 'scans'), PORT: String(PORT), APP_USER: 'test', APP_PASSWORD: 'erstes-passwort', APP_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64') };
  const tmp = path.join(dir, 'import-tmp');
  const gone = (when) => assert.equal(fs.existsSync(tmp), false, `Datei gelöscht: ${when}`);
  fs.mkdirSync(tmp); // Rest eines Absturzes
  fs.writeFileSync(path.join(tmp, 'export'), 'x');
  const srv = spawn(process.execPath, ['--import', './test/agreed.mjs', 'src/server.js'], { env, stdio: 'ignore' });
  t.after(() => srv.kill());
  for (let i = 0; i < 300; i++) { try { await fetch(`${url}/healthz`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
  const login = await fetch(`${url}/api/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'test', password: 'erstes-passwort' }) });
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const send = (body, headers = { cookie }) => fetch(`${url}/api/import/apple/file`, { method: 'POST', headers: { 'content-type': 'application/octet-stream', ...headers }, body });
  const get = async (p) => (await fetch(url + p, { headers: { cookie } })).json();
  const file = (n) => zip([
    ['apple_health_export/export_cda.xml', '<ClinicalDocument></ClinicalDocument>'],
    ['apple_health_export/Exportieren.xml', wrap(steps('iPhone', '2026-03-01 10:00:00', '2026-03-01 10:10:00', n))],
  ]);

  gone('beim Start');
  assert.equal((await send(file(900), {})).status, 401);
  const res = await send(file(900));
  gone('nach Erfolg');
  assert.deepEqual(await res.json(), { imported: 1, ignored: 0, parameters: [{ parameter: 'Schritte', days: 1, from: '2026-03-01', to: '2026-03-01' }], profile: [] });
  assert.equal((await send(file(1200))).status, 200);
  assert.deepEqual((await get('/api/values?parameter=Schritte')).map((v) => v.value), [1200]);

  const bad = await send('Hallo');
  gone('nach falscher Datei');
  assert.equal(bad.status, 400);
  assert.match((await bad.json()).error, /kein Export/);
  assert.equal((await send('')).status, 400);
  gone('nach leerem Upload');

  // Fehler beim Speichern: nichts übernommen, Datei trotzdem weg
  const other = new Database(env.DB_PATH);
  t.after(() => other.close());
  other.exec("CREATE TRIGGER kaputt BEFORE INSERT ON audit_log BEGIN SELECT RAISE(ABORT, 'Test'); END");
  assert.equal((await send(file(5000))).status, 500);
  gone('nach Datenbankfehler');
  other.exec('DROP TRIGGER kaputt');
  assert.deepEqual((await get('/api/values?parameter=Schritte')).map((v) => v.value), [1200]);

  // Abgebrochener Upload: hier gibt es keine Antwort, auf die man warten könnte
  const until = async (cond, what) => {
    for (let i = 0; i < 100; i++) { if (cond()) return; await new Promise((r) => setTimeout(r, 50)); }
    assert.fail(what);
  };
  const half = http.request(`${url}/api/import/apple/file`, { method: 'POST', headers: { cookie, 'content-length': 1000 } });
  half.on('error', () => {});
  half.write('PK');
  await until(() => fs.existsSync(path.join(tmp, 'export')), 'Upload hat nicht begonnen');
  half.destroy();
  await until(() => !fs.existsSync(tmp), 'Datei nach Abbruch nicht gelöscht');
  assert.equal((await get('/api/audit')).length, 2);
});
