import test from 'node:test';
import assert from 'node:assert/strict';
import { passkeyPlace } from '../src/passkey-place.js';

test('Passkeys nur über https mit Namen oder über localhost', () => {
  const at = (url) => passkeyPlace(new URL(url));
  assert.equal(at('https://portal.example'), true);
  assert.equal(at('http://localhost:3001'), true);
  assert.equal(at('http://portal.example'), false);
  assert.equal(at('http://192.168.1.10:3001'), false);
  assert.equal(at('http://127.0.0.1:3001'), false);
  assert.equal(at('https://192.168.1.10'), false);
  assert.equal(at('https://[::1]'), false);
});
