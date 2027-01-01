import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gp-gmail-suche-'));
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));
process.env.DB_PATH = path.join(dir, 't.db');
process.env.APP_ENCRYPTION_KEY = Buffer.alloc(32, 1).toString('base64');
const { buildQuery, looksLikeReport } = await import('../src/gmail.js');

test('Gmail-Suche: Standardbegriffe, eigener Begriff und erkennbare Befunde', () => {
  const q = buildQuery('');
  assert.match(q, /filename:pdf/);
  assert.match(q, /laborbefund/);
  assert.match(q, /arztbrief/);
  assert.match(q, /radiologie/);
  assert.equal(buildQuery('from:muster) OR (x'), 'has:attachment {filename:pdf filename:jpg filename:jpeg filename:png} (from:muster  OR  x)');
  assert.equal(looksLikeReport('Laborbefund März 2020.pdf', 'Ihr Laborbefund', 'Labor Muster'), true);
  assert.equal(looksLikeReport('Bericht.pdf', 'Austrittsbericht', 'Klinik Beispiel'), true);
  assert.equal(looksLikeReport('scan.pdf', 'MRT LWS', 'Radiologie Muster'), true);
  assert.equal(looksLikeReport('Dokument.pdf', 'Unterlagen zu Ihrem Termin', 'Praxis Beispiel'), false);
});
