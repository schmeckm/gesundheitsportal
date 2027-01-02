// Durchlauf im Browser auf einer leeren Installation: Einrichtung, Apple-Import, Systemzustand, Backup, Zurückholen. Alle Daten sind erfunden.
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
const env = { PATH: process.env.PATH, DB_PATH: path.join(dir, 'health.db'), SCAN_DIR: path.join(dir, 'scans'), PORT: String(PORT), APP_USER: 'portal', APP_PASSWORD: 'start-passwort', APP_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64'), PORTAL_USER: os.userInfo().username };
let srv;
const start = async () => {
  srv = spawn(process.execPath, ['src/server.js'], { env, stdio: ['ignore', 'ignore', 'inherit'] });
  for (let i = 0; i < 200; i++) { try { await fetch(`${URL_}/readyz`); break; } catch { await new Promise((r) => { setTimeout(r, 50); }); } }
};
await start();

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

  await head('Portal einrichten');
  await page.getByLabel('Grösse in cm').fill('172');
  await button('Weiter').click();
  await button('Später').click();
  await button('Einrichtung abschliessen').click();
  await page.getByRole('button', { name: /^Benutzermenü/ }).waitFor();

  // Gerät verbinden. Das iPhone schickt an die Adresse aus dem Link, mit dem Schlüssel aus dem Link.
  await menu('Apple Health');
  await button('Gerät verbinden').click();
  await button('Verbindung testen').click();
  await page.getByText('Adresse und Schlüssel stimmen').waitFor();
  await shot('apple-verbinden');
  const link = new URLSearchParams((await page.getByRole('link', { name: 'Messwerte einrichten' }).getAttribute('href')).split('?')[1]);
  const today = new Date().toISOString().slice(0, 10);
  const [key, value] = link.get('headers').split(',');
  const sent = await fetch(link.get('url'), { method: 'POST', headers: { 'content-type': 'application/json', [key]: value }, body: JSON.stringify({ data: { metrics: [{ name: 'step_count', units: 'count', data: [{ date: `${today} 00:00:00 +0100`, qty: 7654 }] }] } }) });
  assert.equal(sent.status, 200);
  await button('Fertig').click();
  await page.getByText('Tageswerte gespeichert').waitFor();
  await page.getByText(/^1 neu, 0 geändert/).waitFor();
  await shot('apple-verlauf');
  await button('Schliessen').click();

  await menu('Systemzustand');
  await page.getByText('Speicherplatz', { exact: true }).waitFor();
  await shot('system');
  await button('Schliessen').click();

  // Backup als Datei, danach ein weiteres Gerät. Nach dem Zurückholen und einem Neustart ist es wieder weg.
  const settings = async () => { await page.getByRole('button', { name: /^Benutzermenü/ }).click(); if (!await button('Einstellungen').isVisible()) await page.locator('.usermenu-list').getByRole('button', { name: /^KI/ }).click(); await button('Einstellungen').click(); };
  await settings();
  const [download] = await Promise.all([page.waitForEvent('download'), button('Backup herunterladen').click()]);
  const backup = path.join(dir, 'backup.zip');
  await download.saveAs(backup);
  await button('Schliessen').click();
  await menu('Apple Health');
  await page.getByLabel('Name für das Gerät').fill('Zweites Gerät');
  await button('Gerät verbinden').click();
  await button('Fertig').click();
  await page.getByText('Zweites Gerät', { exact: true }).waitFor();
  await button('Schliessen').click();
  await settings();
  await page.getByLabel('Backup einspielen').setInputFiles(backup);
  await page.getByText('Die Datei ist geprüft.', { exact: false }).waitFor();
  const gone = new Promise((r) => { srv.once('exit', r); });
  srv.kill();
  await gone;
  await start();
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(URL_);
  await page.getByRole('button', { name: /^Benutzermenü/ }).or(page.getByLabel('Benutzername')).first().waitFor();
  if (await page.getByLabel('Benutzername').isVisible()) await login('portal', 'mein-eigenes-passwort');
  await menu('Apple Health');
  await page.getByText('iPhone', { exact: true }).first().waitFor();
  assert.equal(await page.getByText('Zweites Gerät', { exact: true }).count(), 0);
  await shot('apple-gross');
  assert.deepEqual(problems, []);
  console.log('Browser-Durchlauf bestanden');
} catch (err) {
  await page.screenshot({ path: path.join(shots || os.tmpdir(), 'fehler.png') }).catch(() => {});
  console.error(err.message, problems);
  process.exitCode = 1;
} finally {
  await browser.close();
  srv.kill();
  fs.rmSync(dir, { recursive: true, force: true });
}
