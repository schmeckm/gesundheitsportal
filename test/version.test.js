import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

test('Neuerungen: neueste Version zuerst, jede mit Datum und Text', () => {
  const list = JSON.parse(fs.readFileSync(new URL('../src/changes.json', import.meta.url), 'utf8'));
  const rank = (v) => { const [a, b] = v.split('.').map(Number); return a * 1000 + b; };
  list.forEach((c, i) => {
    assert.match(c.version, /^\d+\.\d+$/);
    assert.match(c.date, /^\d{4}-\d\d-\d\d$/);
    assert.ok(c.items.length && c.items.every((t) => t.trim()), c.version);
    if (i) assert.ok(rank(c.version) < rank(list[i - 1].version) && c.date <= list[i - 1].date, c.version);
  });
});

test('Der frühere Name des Chats steht nicht mehr in Neuerungen und .env.example', () => {
  for (const f of ['src/changes.json', '.env.example']) {
    assert.doesNotMatch(fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'), /\bDr\.?\s*Assist/i, f);
  }
});

test('update.ps1 und update.cmd bleiben für Windows PowerShell 5.1 lesbar', () => {
  const read = (f) => fs.readFileSync(new URL(`../${f}`, import.meta.url));
  const ps = read('update.ps1');
  assert.deepEqual([...ps.subarray(0, 3)], [0xef, 0xbb, 0xbf], 'BOM fehlt, Umlaute wären kaputt');
  // cmd.exe liest die Datei beim Ausführen stückweise, git pull kann sie dabei ersetzen. Deshalb nur eine Zeile.
  assert.equal(read('update.cmd').toString().trim().split('\n').length, 1);
});
