import { createElement as h, Fragment } from 'react';
import { Marked } from 'marked';

// Zeigt Markdown vom Sprachmodell als React-Elemente an. marked zerlegt den Text nur,
// HTML wird nie erzeugt oder eingesetzt: Tags im Text erscheinen als Text.
const parser = new Marked({ gfm: true, breaks: true });

const BR = /^<br\s*\/?>$/i;

const children = (tokens) => (tokens || []).map((t, i) => h(Fragment, { key: i }, node(t)));

function cell(tag, c, key, label) {
  const style = c.align ? { textAlign: c.align } : undefined;
  return h(tag, { key, style, 'data-label': label }, h('div', null, children(c.tokens)));
}

function table(t) {
  return h('div', { className: 'md-table' },
    h('table', null,
      h('thead', null, h('tr', null, t.header.map((c, i) => cell('th', c, i)))),
      h('tbody', null, t.rows.map((r, i) => h('tr', { key: i },
        r.map((c, j) => cell('td', c, j, t.header[j].text.replace(/[*_`]/g, ''))))))));
}

function node(t) {
  switch (t.type) {
    case 'space':
    case 'def':
      return null;
    case 'paragraph': return h('p', null, children(t.tokens));
    // Überschriften bleiben unter der Kartenüberschrift (h2)
    case 'heading': return h(t.depth <= 2 ? 'h3' : 'h4', null, children(t.tokens));
    case 'list':
      return h(t.ordered ? 'ol' : 'ul', t.ordered && t.start !== 1 ? { start: t.start } : null,
        t.items.map((it, i) => h('li', { key: i }, children(it.tokens))));
    case 'checkbox': return t.checked ? '☑ ' : '☐ ';
    case 'table': return table(t);
    case 'blockquote': return h('blockquote', null, children(t.tokens));
    case 'code': return h('pre', null, h('code', null, t.text));
    case 'hr': return h('hr');
    case 'strong': return h('strong', null, children(t.tokens));
    case 'em': return h('em', null, children(t.tokens));
    case 'codespan': return h('code', null, t.text);
    case 'br': return h('br');
    // Einzelne Tilden heissen hier «ungefähr» und streichen nichts durch
    case 'del': return t.raw.startsWith('~~') ? h('del', null, children(t.tokens)) : t.raw;
    case 'link':
      // Nie anklickbar: Ein präparierter Befund könnte die KI dazu bringen, eigene Werte in einer Adresse zu verstecken.
      // Die Adresse steht sichtbar daneben.
      return h(Fragment, null, children(t.tokens), /^https?:/i.test(t.href) && t.href !== t.text ? ` (${t.href})` : null);
    // Bilder werden nicht geladen, sonst gingen Anfragen an fremde Server
    case 'image': return t.text;
    case 'html': return BR.test(t.raw.trim()) ? h('br') : t.raw;
    case 'escape': return t.text;
    default: return t.tokens ? h(Fragment, null, children(t.tokens)) : t.text ?? t.raw;
  }
}

export function Markdown({ text }) {
  return h('div', { className: 'md' }, children(parser.lexer(String(text ?? ''))));
}
