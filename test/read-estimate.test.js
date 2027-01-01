import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PDFDocument } from '@cantoo/pdf-lib';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gp-schaetz-'));
process.env.DB_PATH = path.join(dir, 'einheit.db');
process.env.APP_ENCRYPTION_KEY = Buffer.alloc(32, 1).toString('base64');

const { db } = await import('../src/db.js');
const { costOf } = await import('../src/ai-costs.js');
const {
  PROMPT_TOKENS, OUTPUT_TOKENS, cleanFacts, estimateMany, estimateRead, estimateStored,
  imageTokens, inspectDocument, pdfPagesFromSize, tokensOf,
} = await import('../src/read-estimate.js');

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082', 'hex');

async function pdfWithPages(n) {
  const doc = await PDFDocument.create();
  for (let i = 0; i < n; i++) doc.addPage([200, 200]);
  return Buffer.from(await doc.save());
}

test('Tokens und Preis ohne Aufruf der KI', async () => {
  assert.ok(PROMPT_TOKENS > 1000);
  assert.equal(OUTPUT_TOKENS, 2000);
  assert.equal(pdfPagesFromSize(1), 1);
  assert.equal(pdfPagesFromSize(20_000), 1);
  assert.equal(pdfPagesFromSize(20_001), 2);
  assert.equal(pdfPagesFromSize(3_000_000), 100);

  const one = tokensOf({ mime: 'application/pdf', size: 800, pages: 1 }, 'claude-sonnet-5-6');
  const two = tokensOf({ mime: 'application/pdf', size: 800, pages: 2 }, 'claude-sonnet-5-6');
  assert.equal(two.input_tokens - one.input_tokens, 4568);
  assert.equal(one.output_tokens, 2000);

  const guessed = tokensOf({ mime: 'application/pdf', size: 50_000 }, 'claude-sonnet-5-6');
  assert.equal(guessed.pages, 3);
  assert.ok(guessed.input_tokens > one.input_tokens);

  assert.equal(imageTokens(1, 1, 'claude-sonnet-5-6'), 1);
  assert.equal(imageTokens(1920, 1080, 'claude-sonnet-4-6'), 1568);
  assert.equal(imageTokens(null, null, 'claude-sonnet-5-6'), 4784);
  assert.equal(imageTokens(null, null, 'claude-sonnet-4-6'), 1568);

  const photo = estimateRead({ mime: 'image/png', size: PNG.length, width: 1, height: 1 }, 'claude-sonnet-5-6');
  const pdf = estimateRead({ mime: 'application/pdf', size: 800, pages: 1 }, 'claude-sonnet-5-6');
  assert.equal(photo.approximate, true);
  assert.ok(pdf.cost > photo.cost);
  const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-12, `${a} statt ${b}`);
  near(pdf.cost, costOf('claude-sonnet-5-6', { input_tokens: pdf.input_tokens, output_tokens: 2000 }).cost);
  assert.ok(estimateRead({ mime: 'application/pdf', size: 800, pages: 1 }, 'claude-opus-5-6').cost > pdf.cost);
  assert.equal(estimateRead({ mime: 'application/pdf', size: 800, pages: 1 }, 'ollama/llama').cost, 0);

  const both = estimateMany([
    { mime: 'application/pdf', size: 800, pages: 1 },
    { mime: 'image/png', size: PNG.length, width: 1, height: 1 },
  ], 'claude-sonnet-5-6');
  near(both.cost, pdf.cost + photo.cost);

  assert.equal(cleanFacts({ mime: 'application/pdf', size: 12, pages: 2 }).pages, 2);
  assert.equal(cleanFacts({ filename: 'Labor.PDF', size: 12 }).mime, 'application/pdf');
  assert.equal(cleanFacts({ mime: 'application/pdf', size: 0 }), null);
  assert.equal(cleanFacts({ mime: 'text/plain', size: 12 }), null);

  const twoPages = await pdfWithPages(2);
  assert.deepEqual(await inspectDocument(twoPages, 'application/pdf'), { pages: 2 });
  assert.deepEqual(await inspectDocument(PNG, 'image/png'), { width: 1, height: 1 });
  assert.deepEqual(await inspectDocument(Buffer.from('%PDF-1.4 kein echtes PDF'), 'application/pdf'), {});
  const stored = await estimateStored(twoPages, 'application/pdf', 'claude-sonnet-5-6');
  assert.equal(stored.pages, 2);
  assert.equal(stored.approximate, true);
});

test('Schätzung über die Schnittstelle, ohne die KI aufzurufen', async (t) => {
  const PORT = 4188;
  const url = `http://127.0.0.1:${PORT}`;
  const log = path.join(dir, 'log');
  fs.writeFileSync(log, '');
  const env = {
    PATH: process.env.PATH, DB_PATH: path.join(dir, 't.db'), SCAN_DIR: path.join(dir, 'scans'), PORT: String(PORT),
    APP_USER: 'anna', APP_PASSWORD: 'passwort-anna', APP_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64'),
    ANTHROPIC_API_KEY: 'test-key-not-real', MOCK_REPLY: path.join(dir, 'reply'), MOCK_LOG: log,
  };
  fs.writeFileSync(env.MOCK_REPLY, JSON.stringify({ doc_type: 'Laborbefund', values: [] }));
  const srv = spawn(process.execPath, ['--import', './test/mock-anthropic.mjs', '--import', './test/agreed.mjs', 'src/server.js'], { env, stdio: 'ignore' });
  t.after(() => srv.kill());
  for (let i = 0; i < 300; i++) { try { await fetch(`${url}/healthz`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }

  let cookie = '';
  const call = async (method, p, body) => {
    const form = body instanceof FormData;
    const r = await fetch(url + p, { method, headers: { cookie, ...(body && !form && { 'content-type': 'application/json' }) }, body: form ? body : body && JSON.stringify(body) });
    if (p === '/api/login') cookie = r.headers.get('set-cookie').split(';')[0];
    return { status: r.status, data: await r.json() };
  };
  const sent = () => fs.readFileSync(log, 'utf8').length;

  assert.equal((await call('POST', '/api/documents/estimate', { files: [{ mime: 'application/pdf', size: 12 }] })).status, 401);
  await call('POST', '/api/login', { username: 'anna', password: 'passwort-anna' });

  const before = sent();
  let r = await call('POST', '/api/documents/estimate', { files: [{ mime: 'application/pdf', size: 40_000, pages: 2 }] });
  assert.equal(r.status, 200);
  assert.equal(r.data.approximate, true);
  assert.ok(r.data.cost > 0);
  assert.equal(r.data.files[0].pages, 2);
  assert.equal(r.data.model, 'claude-sonnet-5-6');
  assert.doesNotMatch(JSON.stringify(r.data), /test-key|ANTHROPIC|api[_-]?key/i);
  assert.equal((await call('POST', '/api/documents/estimate', { files: [] })).status, 400);
  assert.equal((await call('POST', '/api/documents/estimate', { files: [{ mime: 'application/pdf' }] })).status, 400);

  const twoPages = await pdfWithPages(2);
  const fd = new FormData();
  fd.append('file', new Blob([twoPages], { type: 'application/pdf' }), 'zwei.pdf');
  const up = await call('POST', '/api/documents', fd);
  assert.equal(up.status, 200);
  r = await call('GET', `/api/documents/${up.data.id}/estimate`);
  assert.equal(r.status, 200);
  assert.equal(r.data.approximate, true);
  assert.equal(r.data.pages, 2);
  assert.ok(r.data.cost > 0);
  assert.equal((await call('GET', '/api/documents/99/estimate')).status, 404);

  const guessed = await call('POST', '/api/documents/estimate', { files: [{ filename: 'Scan.jpg', size: 80_000 }] });
  assert.equal(guessed.status, 200);
  assert.equal(guessed.data.files[0].input_tokens, PROMPT_TOKENS + 4784);

  assert.equal(sent(), before + 1); // nur das Hochladen hat die KI gerufen, die Schätzungen nicht
});

test.after(() => {
  try { db.close(); } catch {}
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
});
