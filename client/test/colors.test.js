import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const SRC = new URL('../src/', import.meta.url);
const read = (f) => fs.readFileSync(new URL(f, SRC), 'utf8');

test('Farbwerte stehen nur in styles.css, überall sonst var(--…) oder themed(…)', () => {
  const found = [];
  for (const f of fs.readdirSync(SRC)) {
    const text = f === 'styles.css' ? read(f).slice(read(f).indexOf('* { box-sizing')) : read(f);
    for (const line of text.split('\n')) if (/#[0-9a-f]{3,8}\b(?!["'`]?>)|rgba?\((?!var)/i.test(line.replace(/href="#\w+"|url\(#\w+\)|=== '#\w+'/g, ''))) found.push(`${f}: ${line.trim().slice(0, 100)}`);
  }
  assert.deepEqual(found, []);
});

test('Jede benutzte Farbe ist definiert', () => {
  const css = fs.readdirSync(SRC).map(read).join('\n');
  const defined = new Set([...css.matchAll(/(--[\w-]+)['"]?\s*:/g)].map((m) => m[1]));
  const used = [...css.matchAll(/var\((--[\w-]+)/g), ...css.matchAll(/themed\('([\w-]+)/g)].map((m) => (m[1].startsWith('--') ? m[1] : `--${m[1]}`));
  assert.deepEqual([...new Set(used)].filter((n) => !defined.has(n)), []);
});
