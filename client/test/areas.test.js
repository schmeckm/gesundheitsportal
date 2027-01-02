import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { AREAS, parseHash } from '../src/areas.js';

test('Adressen führen zum richtigen Bereich, unbekannte zur Startseite', () => {
  assert.deepEqual(parseHash(''), { page: '', sub: '' });
  assert.deepEqual(parseHash('#werte/schilddruese'), { page: 'werte', sub: 'schilddruese' });
  assert.deepEqual(parseHash('#werte/gibtesnicht'), { page: 'werte', sub: '' });
  assert.deepEqual(parseHash('#hinzufuegen/checkin'), { page: 'hinzufuegen', sub: 'checkin' });
  assert.deepEqual(parseHash('#quatsch'), { page: '', sub: '' });
});

test('Jeder Unterpunkt hat eine Karte', () => {
  const app = fs.readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
  for (const { id, tabs } of AREAS) {
    if (id === 'hinzufuegen') continue;
    for (const [sub] of tabs || [['']]) assert.ok(app.includes(`'${id}/${sub}':`), `${id}/${sub}`);
  }
});

test('Das Heimakte-Zeichen führt zur Übersicht', () => {
  const app = fs.readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
  assert.match(app, /className="brand"[\s\S]*href="#"/);
  assert.match(app, /aria-label="Zur Übersicht"/);
});

test('Der Chat heisst Akte fragen', () => {
  assert.equal(AREAS.find((a) => a.id === 'assistant').label, 'Akte fragen');
  const chat = fs.readFileSync(new URL('../src/cards-a.jsx', import.meta.url), 'utf8');
  assert.match(chat, /title="Akte fragen"/);
  assert.doesNotMatch(chat, /Dr\. Assistant/);
});

test('Handy verbinden bleibt ausgeblendet, solange die native App fehlt', () => {
  const menu = fs.readFileSync(new URL('../src/UserMenu.jsx', import.meta.url), 'utf8');
  assert.doesNotMatch(menu, /Handy verbinden/);
});

test('Beim Login lässt sich das Passwort anzeigen', () => {
  const login = fs.readFileSync(new URL('../src/Login.jsx', import.meta.url), 'utf8');
  const field = fs.readFileSync(new URL('../src/password-field.jsx', import.meta.url), 'utf8');
  assert.match(login, /<PasswordField label="Passwort"/);
  assert.match(field, /aria-label=\{show \? 'Passwort verbergen' : 'Passwort anzeigen'\}/);
  assert.match(field, /type="button"/);
  assert.match(field, /<Eye /);
});

test('Die dunkle Ansicht steht als Schalter in der Kopfzeile', () => {
  const app = fs.readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
  const menu = fs.readFileSync(new URL('../src/UserMenu.jsx', import.meta.url), 'utf8');
  const toggle = fs.readFileSync(new URL('../src/theme-toggle.jsx', import.meta.url), 'utf8');
  assert.match(app, /<ThemeToggle /);
  assert.doesNotMatch(menu, /Dunkle Ansicht|Helle Ansicht/);
  assert.match(toggle, /role="switch"/);
  assert.match(toggle, /aria-label="Dunkle Ansicht"/);
});

test('Gmail-Ansehen zeichnet das PDF, statt es in einen leeren Rahmen zu legen', () => {
  const gmail = fs.readFileSync(new URL('../src/gmail.jsx', import.meta.url), 'utf8');
  const preview = fs.readFileSync(new URL('../src/pdf-preview.jsx', import.meta.url), 'utf8');
  assert.match(gmail, /<PdfPreview /);
  assert.doesNotMatch(gmail, /<iframe /);
  assert.match(preview, /pdfjs-dist/);
});

test('Apple Health erklärt Datei und Push für Einsteiger', () => {
  const help = fs.readFileSync(new URL('../src/apple-weg.jsx', import.meta.url), 'utf8');
  const settings = fs.readFileSync(new URL('../src/settings.jsx', import.meta.url), 'utf8');
  const card = fs.readFileSync(new URL('../src/cards-a.jsx', import.meta.url), 'utf8');
  assert.match(help, /holt die Werte nicht vom iPhone/);
  assert.match(help, /127\.0\.0\.1/);
  assert.match(settings, /<AppleWeg \/>/);
  assert.match(card, /Wie kommen die Werte hierher/);
});
