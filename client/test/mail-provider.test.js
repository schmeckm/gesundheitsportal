import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mailProvider } from '../src/mail-provider.js';

test('Adresse ohne @ oder ohne Name ergibt keinen Anbieter', () => {
  assert.equal(mailProvider(''), null);
  assert.equal(mailProvider('anna.gmail.com'), null);
  assert.equal(mailProvider('@gmail.com'), null);
});

test('Gmail nutzt die Google-Anmeldung, auch mit Grossbuchstaben und Leerzeichen', () => {
  const p = mailProvider('  Anna@GMAIL.com ');
  assert.equal(p.name, 'Gmail');
  assert.equal(p.route, 'gmail');
  assert.equal(p.available, true);
});

test('GMX, web.de und Bluewin nutzen den IMAP-Zugang', () => {
  assert.equal(mailProvider('a@gmx.de').route, 'imap');
  assert.equal(mailProvider('a@web.de').key, 'webde');
  assert.equal(mailProvider('b@bluewin.ch').key, 'bluewin');
});

test('Outlook ist noch nicht angebunden, unbekannte Domain ebenso', () => {
  assert.equal(mailProvider('b@outlook.com').available, false);
  assert.deepEqual(mailProvider('c@firma.example'), { name: null, route: null, key: null, available: false });
});
