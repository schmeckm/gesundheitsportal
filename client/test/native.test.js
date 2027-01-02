import test from 'node:test';
import assert from 'node:assert/strict';
import { pairCode, portalUrl, phoneReadOptions } from '../src/native.js';

test('Native App akzeptiert ausschliesslich einen HTTPS-Ursprung', () => {
  assert.equal(portalUrl('https://Portal.example:8443/'), 'https://portal.example:8443');
  for (const value of ['', 'http://portal.example', 'https://localhost', 'https://127.1',
    'https://*.example', 'https://user@portal.example', 'https://portal.example/path',
    'https://portal.example#pair=abc', 'https://portal.example?q=test', 'javascript:alert(1)']) {
    assert.throws(() => portalUrl(value), /HTTPS/);
  }
});

test('Kopplungscode: leer oder nur unbedenkliche Zeichen', () => {
  assert.equal(pairCode(''), '');
  const code = 'Ab_12-x'.padEnd(22, 'x');
  assert.equal(pairCode(' ' + code + ' '), code);
  assert.throws(() => pairCode('short'), /Kopplungscode/);
  assert.throws(() => pairCode('a b'), /Kopplungscode/);
});

test('Telefonimport nutzt 30 Tage als Standard und akzeptiert nur die angebotenen Zeiträume', () => {
  assert.deepEqual(phoneReadOptions(), { days: 30 });
  for (const days of [7, 30, 90]) assert.deepEqual(phoneReadOptions(days), { days });
  for (const days of [0, 91, '30', null]) assert.throws(() => phoneReadOptions(days));
});
