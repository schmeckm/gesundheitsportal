import test from 'node:test';
import assert from 'node:assert/strict';
import { pairCode, portalUrl } from '../src/native.js';

test('Portal-Adresse: nur http und https, Ursprung ohne Pfad', () => {
  assert.equal(portalUrl('https://portal.example/pfad'), 'https://portal.example');
  assert.equal(portalUrl('portal.example'), 'https://portal.example');
  assert.equal(portalUrl('http://192.168.1.10:3000'), 'http://192.168.1.10:3000');
  assert.throws(() => portalUrl(''), /Adresse/);
  assert.throws(() => portalUrl('javascript:alert(1)'), /https/);
  assert.throws(() => portalUrl('ftp://portal.example'), /https/);
});

test('Kopplungscode: leer oder nur unbedenkliche Zeichen', () => {
  assert.equal(pairCode(''), '');
  assert.equal(pairCode(' Ab_12-x '), 'Ab_12-x');
  assert.throws(() => pairCode('a b'), /Kopplungscode/);
});
