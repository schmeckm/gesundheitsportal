// Durchlauf im Browser auf einer leeren Installation: Einrichtung, Apple-Import, Backup, Zurückholen, Löschen. Alle Daten sind erfunden.
// Aufruf: npm run build --prefix client && node test/e2e/portal.mjs [Ordner für Bilder]   Braucht Playwright mit Chromium.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const shots = process.argv[2];
const PORT = 4140;
const URL_ = `http://localhost:${PORT}`;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gp-e2e-'));
const env = { PATH: process.env.PATH, DB_PATH: path.join(dir, 'health.db'), SCAN_DIR: path.join(dir, 'scans'), PORT: String(PORT), APP_USER: 'portal', APP_PASSWORD: 'start-passwort', PORTAL_USER: os.userInfo().username };
let srv;
let ending = false;
// Wie Docker: nach einem Ende mit Fehlercode gleich wieder starten
const start = () => { srv = spawn(process.execPath, ['src/server.js'], { env, stdio: ['ignore', 'ignore', 'inherit'] }); srv.once('exit', (code) => { if (!ending && code) start(); }); };
start();
for (let i = 0; i < 200; i++) { try { await fetch(`${URL_}/readyz`); break; } catch { await new Promise((r) => { setTimeout(r, 50); }); } }

const browser = await chromium.launch({ channel: process.env.E2E_CHANNEL });
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: shots ? 2 : 1, acceptDownloads: true });
page.setDefaultTimeout(8000);
const problems = [];
page.on('pageerror', (e) => problems.push(e.message));
page.on('console', (m) => { if (m.type() === 'error' && !/status of (401|403|409|502)|Failed to load resource/.test(m.text())) problems.push(m.text()); });
const button = (name, exact = true) => page.getByRole('button', { name, exact });
const head = (name) => page.getByRole('heading', { name, exact: true }).waitFor();
const shot = async (name) => {
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert.ok(wide <= 0, `${name}: Seite ist ${wide} px zu breit`);
  if (shots) await page.screenshot({ path: path.join(shots, `${name}.png`) });
};
const login = async (user, password) => { await page.getByLabel('Benutzername').fill(user); await page.getByLabel('Passwort', { exact: true }).fill(password); await button('Anmelden').click(); };
const menu = async (name) => { await page.getByRole('button', { name: /^Benutzermenü/ }).click(); await button(name).click(); };

try {
  await page.goto(URL_);
  await login('portal', 'falsch-falsch');
  await page.getByText('Benutzername oder Passwort falsch').waitFor();
  await login('portal', 'start-passwort');
  await head('Eigenes Passwort setzen');
  await page.getByLabel('Startpasswort').fill('start-passwort');
  await page.getByLabel(/^Neues Passwort, /).fill('mein-eigenes-passwort');
  await page.getByLabel('Neues Passwort wiederholen').fill('mein-eigenes-passwort');
  await button('Speichern').click();
  await page.getByRole('checkbox').check();
  await page.locator('.notice-card .btn.primary').click();

  await head('Willkommen');
  await shot('1-willkommen');
  await button('Los geht’s').click();
  await head('Dein Benutzerkonto');
  await page.getByLabel(/^Benutzername/).fill('anna');
  await button('Weiter').click();
  await head('Sicherheit');
  // Unterbrechen: Nach dem neuen Anmelden geht es hier weiter
  await button('Später weitermachen').click();
  await login('anna', 'mein-eigenes-passwort');
  await head('Sicherheit');
  await shot('3-sicherheit');
  await button('Ohne Passkey weiter').click();
  await head('Dein Gesundheitsprofil');
  await page.getByLabel('Grösse in cm').fill('172');
  await button('Weiter').click();
  await head('Apple Health verbinden');
  await button('Gerät verbinden').click();
  await button('Verbindung testen').click();
  await page.getByText('Adresse und Schlüssel stimmen').waitFor();
  await shot('5-apple');
  const link = new URLSearchParams((await page.getByRole('link', { name: 'Messwerte einrichten' }).getAttribute('href')).split('?')[1]);
  await button('Weiter').click();
  await head('Erste Datenübertragung');
  // Das iPhone schickt an die Adresse aus dem Link, mit dem Schlüssel aus dem Link
  const today = new Date().toISOString().slice(0, 10);
  const [key, value] = link.get('headers').split(',');
  const sent = await fetch(link.get('url'), { method: 'POST', headers: { 'content-type': 'application/json', [key]: value }, body: JSON.stringify({ data: { metrics: [{ name: 'step_count', units: 'count', data: [{ date: `${today} 00:00:00 +0100`, qty: 7654 }] }] } }) });
  assert.equal(sent.status, 200);
  await button('Prüfen').click();
  await page.getByText('Das hat geklappt.').waitFor();
  await shot('6-uebertragung');
  await button('Weiter').click();

  await head('Datensicherung');
  await page.getByLabel(/^Neues Passwort nur für das Backup/).fill('ein langes Backup-Passwort');
  await page.getByLabel('Backup-Passwort wiederholen').fill('ein langes Backup-Passwort');
  await page.getByLabel(/^Dein Passwort fürs Portal/).fill('mein-eigenes-passwort');
  const [download] = await Promise.all([page.waitForEvent('download'), button('Backup herunterladen').click()]);
  const backup = path.join(dir, 'sicher.backup');
  await download.saveAs(backup);
  await page.getByText('Backup erstellt.').waitFor();
  await shot('7-backup');
  await button('Weiter').click();
  await head('Einrichtung abschliessen');
  await button('Portal öffnen').click();
  await page.getByRole('button', { name: /^Benutzermenü/ }).waitFor();
  await page.reload();
  await page.getByRole('button', { name: /^Benutzermenü/ }).waitFor(); // der Assistent kommt nicht wieder

  await menu('Apple Health verbinden');
  await page.getByText('Tageswerte gespeichert').waitFor();
  await shot('apple-seite');
  await button('Schliessen').click();
  await menu('Meine Daten und Geräte');
  await page.getByText('(dieses Gerät)').waitFor();
  await shot('meine-daten');
  await button('Schliessen').click();

  // Backup zurückholen: Das Portal startet neu, und das Konto aus dem Backup gilt
  await menu('System und Backup');
  await page.getByText('Speicherplatz', { exact: true }).waitFor();
  await shot('system');
  await page.getByText('Backup zurückholen').click();
  await page.getByLabel('Backup-Datei').setInputFiles(backup);
  await page.getByLabel('Passwort des Backups').fill('ein langes Backup-Passwort');
  await page.getByLabel('Dein jetziges Passwort fürs Portal').fill('mein-eigenes-passwort');
  await button('Prüfen und ersetzen').click();
  await page.getByText('Das Portal startet neu.', { exact: false }).waitFor();
  await page.getByLabel('Benutzername').waitFor({ timeout: 30000 });
  await login('anna', 'mein-eigenes-passwort');
  await head('Datensicherung'); // Stand zur Zeit des Backups: Die Einrichtung war noch nicht fertig
  await button('Später erledigen').click();
  await button('Portal öffnen').click();

  // Dunkel und am Computer
  await menu('Dunkle Ansicht');
  await page.setViewportSize({ width: 1280, height: 800 });
  await menu('System und Backup');
  await page.getByText('Speicherplatz', { exact: true }).waitFor();
  await shot('system-dunkel-gross');
  await button('Schliessen').click();
  await menu('Meine Daten und Geräte');
  await button('Löschen …').click();
  await page.getByLabel(/LÖSCHEN eintippen/).fill('LÖSCHEN');
  await page.getByLabel(/^Dein eigenes Passwort/).fill('mein-eigenes-passwort');
  await button('Endgültig löschen').click();
  await page.getByLabel('Benutzername').waitFor({ timeout: 30000 });
  await login('anna', 'mein-eigenes-passwort');
  await page.getByText('Benutzername oder Passwort falsch').waitFor();
  assert.deepEqual(problems, []);
  console.log('Browser-Durchlauf bestanden');
} catch (err) {
  await page.screenshot({ path: path.join(shots || os.tmpdir(), 'fehler.png') }).catch(() => {});
  console.error(err.message, problems);
  process.exitCode = 1;
} finally {
  ending = true;
  await browser.close();
  srv.kill();
  fs.rmSync(dir, { recursive: true, force: true });
}
