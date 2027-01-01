import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Markdown } from '../src/markdown.js';

const html = (text) => renderToStaticMarkup(createElement(Markdown, { text }));

// Alle Werte sind erfunden.
test('Tabelle, Fettschrift und Listen werden formatiert', () => {
  const out = html('**Übersicht**\n\n| Wert | Ergebnis |\n|---|---|\n| Testwert A | **12,3** mg/L |\n\n- **Eins:** a\n- Zwei\n\n3. Drei');
  assert.match(out, /<strong>Übersicht<\/strong>/);
  assert.match(out, /<th><div>Wert<\/div><\/th>/);
  assert.match(out, /<td data-label="Ergebnis"><div><strong>12,3<\/strong> mg\/L<\/div><\/td>/);
  assert.match(out, /<ul><li><strong>Eins:<\/strong> a<\/li><li>Zwei<\/li><\/ul>/);
  assert.match(out, /<ol start="3"><li>Drei<\/li><\/ol>/);
  assert.doesNotMatch(out, /\*\*|\|/);
});

test('HTML bleibt Text, nur <br> wird zum Umbruch', () => {
  const out = html('<img src=x onerror=alert(1)>\n\nText <script>alert(1)</script> a<br>b');
  assert.doesNotMatch(out, /<img|<script/);
  assert.match(out, /&lt;script&gt;/);
  assert.match(out, /a<br\/>b/);
});

test('Links aus KI-Texten sind nicht anklickbar, die Adresse ist sichtbar, keine Bilder', () => {
  const out = html('[a](javascript:alert(1)) [b](https://example.org) ![Bild](https://example.org/x.png)');
  assert.doesNotMatch(out, /javascript:|<img/);
  assert.doesNotMatch(out, /<a /);
  assert.match(out, /b \(https:\/\/example.org\)/);
  assert.equal(html('https://example.org').match(/example/g).length, 1);
});

test('Sonderzeichen in Messwerten bleiben erhalten', () => {
  assert.equal(html('A < 5 & B > 3, ~5–~6 mg'), '<div class="md"><p>A &lt; 5 &amp; B &gt; 3, ~5–~6 mg</p></div>');
  assert.match(html('`a < b`'), /<code>a &lt; b<\/code>/);
  assert.equal(html(undefined), '<div class="md"></div>');
});
