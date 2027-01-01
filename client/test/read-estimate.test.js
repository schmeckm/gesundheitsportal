import test from 'node:test';
import assert from 'node:assert/strict';
import { mimeFromName } from '../src/read-estimate.js';

test('Dateityp aus Name oder Angabe', () => {
  assert.equal(mimeFromName('Laborbefund.PDF'), 'application/pdf');
  assert.equal(mimeFromName('seite.jpeg'), 'image/jpeg');
  assert.equal(mimeFromName('foto.PNG'), 'image/png');
  assert.equal(mimeFromName('x', 'image/jpeg'), 'image/jpeg');
  assert.equal(mimeFromName('notiz.txt'), '');
});
