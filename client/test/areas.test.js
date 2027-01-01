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
