// Zusammenfassung für den Arzttermin als PDF vom Server. Gleicher Inhalt wie public/chronologie.html, dort druckt der Browser.
// Eigene Schrift statt der PDF-Standardschriften: Die kennen weder ≥ noch griechische Buchstaben noch ⚠.
import fs from 'node:fs';
import { PDFDocument, rgb } from '@cantoo/pdf-lib';
import fontkit from '@cantoo/fontkit';

const FONTS = ['DejaVuSansCondensed.ttf', 'DejaVuSansCondensed-Bold.ttf'].map((f) => fs.readFileSync(new URL(`./fonts/${f}`, import.meta.url)));
const [W, H] = [595.28, 841.89];
const X = 40;
const WIDTH = W - 2 * X;
const TOP = H - 45;
const BOTTOM = 52;
const PAD = 4;
const INK = rgb(0.11, 0.14, 0.2);
const MUTED = rgb(0.36, 0.4, 0.5);
const WARN = rgb(0.72, 0.11, 0.11);
const LINE = rgb(0.86, 0.88, 0.92);
const MEASUREMENTS = 4; // wie auf der Druckseite
const LEGAL = 'Auszug aus dem Gesundheitsportal, keine ärztliche Beurteilung';

const date = (d) => (/^\d{4}(-\d{2}){0,2}$/.test(d || '') ? d.split('-').reverse().join('.') : d || 'ohne Datum');
const num = (n, digits) => n.toLocaleString('de-CH', digits == null ? { maximumFractionDigits: 3 } : { minimumFractionDigits: digits, maximumFractionDigits: digits });
const range = (p) => {
  const text = p.ref_low != null && p.ref_high != null ? `${num(p.ref_low)}–${num(p.ref_high)}` : p.ref_low != null ? `ab ${num(p.ref_low)}` : p.ref_high != null ? `bis ${num(p.ref_high)}` : '–';
  return text + (p.ref_source ? ` (${p.ref_source})` : '');
};

class Writer {
  constructor(doc, regular, bold) {
    Object.assign(this, { doc, regular, bold, pages: [], glyphs: new Set(regular.getCharacterSet()), widths: new Map() });
    this.newPage();
  }

  newPage() {
    this.page = this.doc.addPage([W, H]);
    this.pages.push(this.page);
    this.y = TOP;
  }

  // Zeichen ausserhalb der Schrift, zum Beispiel Emojis, als Kästchen: So fällt auf, dass dort etwas stand
  clean(s) {
    return [...String(s ?? '').normalize('NFC').replace(/[\u200b-\u200f\u2028-\u202e\ufe0e\ufe0f\ufeff]/g, '').replace(/\r\n?/g, '\n').replace(/[\t\u00a0\u202f]/g, ' ')]
      .map((c) => (c === '\n' || this.glyphs.has(c.codePointAt(0)) ? c : '□')).join('');
  }

  width(s, size, font) {
    const key = `${font === this.bold ? 'b' : 'r'}${s}`;
    if (!this.widths.has(key)) this.widths.set(key, font.widthOfTextAtSize(s, 1000));
    return (this.widths.get(key) * size) / 1000;
  }

  wrap(text, width, size, font) {
    const lines = [];
    for (const part of this.clean(text).split('\n')) {
      let line = '';
      for (let word of part.split(/ +/)) {
        const joined = line ? `${line} ${word}` : word;
        if (this.width(joined, size, font) <= width) { line = joined; continue; }
        if (line) lines.push(line);
        while (this.width(word, size, font) > width) { // ein Wort, das breiter ist als die Spalte
          let n = word.length - 1;
          while (n > 1 && this.width(word.slice(0, n), size, font) > width) n--;
          if (n < 1) break;
          lines.push(word.slice(0, n));
          word = word.slice(n);
        }
        line = word;
      }
      lines.push(line);
    }
    return lines;
  }

  draw(s, x, y, size, font, color) {
    if (s) this.page.drawText(s, { x, y, size, font, color });
  }

  text(text, { size = 9, bold = false, color = INK, gap = 4, indent = 0 } = {}) {
    const font = bold ? this.bold : this.regular;
    for (const line of this.wrap(text, WIDTH - indent, size, font)) {
      if (this.y - size * 1.4 < BOTTOM) this.newPage();
      this.y -= size * 1.4;
      this.draw(line, X + indent, this.y + size * 0.3, size, font, color);
    }
    this.y -= gap;
  }

  // Eine Überschrift steht nie allein unten auf der Seite
  heading(text, size = 12) {
    if (this.y - 70 < BOTTOM) this.newPage();
    this.y -= size === 12 ? 10 : 4;
    this.text(text, { size, bold: true, gap: size === 12 ? 2 : 3 });
    if (size === 12) this.rule(INK, 5);
  }

  rule(color = LINE, gap = 0) {
    this.page.drawLine({ start: { x: X, y: this.y }, end: { x: X + WIDTH, y: this.y }, thickness: 0.6, color });
    this.y -= gap;
  }

  list(items) {
    for (const { text, warn } of items) {
      if (this.y - 13 < BOTTOM) this.newPage();
      this.draw('•', X + 2, this.y - 9, 9, this.regular, INK);
      this.text(text, { indent: 12, gap: 2, color: warn ? WARN : INK });
    }
  }

  // columns: [Titel, Anteil der Breite]. Zelle: Text, { points } für die Verlaufslinie oder Liste von { text, bold, color }.
  table(columns, rows) {
    const size = 8.5;
    const step = size * 1.35;
    const total = columns.reduce((n, [, w]) => n + w, 0);
    let x = X;
    const cols = columns.map(([title, w]) => { const c = { title, x, w: (w / total) * WIDTH }; x += c.w; return c; });
    const layout = (cells, style = {}) => cells.map((cell, i) => {
      if (cell?.points) return [{ points: cell.points, w: cols[i].w - 2 * PAD }, null];
      return (Array.isArray(cell) ? cell : [{ text: cell }]).flatMap((part) => {
        const font = part.bold || style.bold ? this.bold : this.regular;
        return this.wrap(part.text, cols[i].w - 2 * PAD, size, font).map((line) => ({ line, font, color: part.color || style.color || INK }));
      });
    });
    const put = (cells) => {
      const count = Math.max(...cells.map((c) => c.length));
      for (let n = 0; n < count; n++) {
        if (this.y - step - PAD < BOTTOM) { this.newPage(); this.y -= PAD; }
        this.y -= step;
        cells.forEach((c, i) => {
          if (c[n]?.points) this.spark(c[n].points, cols[i].x + PAD, this.y + step, c[n].w);
          else if (c[n]) this.draw(c[n].line, cols[i].x + PAD, this.y + size * 0.3, size, c[n].font, c[n].color);
        });
      }
      this.y -= PAD / 2;
      this.rule(LINE, PAD / 2);
      return count;
    };
    const head = layout(columns.map(([t]) => t), { bold: true, color: MUTED });
    put(head);
    for (const row of rows) {
      const cells = layout(row);
      const height = Math.max(...cells.map((c) => c.length)) * step + 2 * PAD;
      // Zeilen zusammenhalten, ausser sie sind selbst höher als eine Seite
      if (this.y - height < BOTTOM && height < TOP - BOTTOM - 60) { this.newPage(); put(head); }
      put(cells);
    }
    this.y -= 4;
  }

  // Verlaufslinie, waagrecht nach Datum. Erst ab zwei Messungen.
  spark(points, x, top, width) {
    if (points.length < 2) return;
    const h = 20;
    const place = (v, all, length) => {
      const [min, max] = [Math.min(...all), Math.max(...all)];
      return max > min ? 2 + ((v - min) / (max - min)) * (length - 4) : length / 2;
    };
    const times = points.map((p) => Date.parse(p.day));
    const values = points.map((p) => p.value);
    const at = points.map((p, i) => ({ x: x + place(times[i], times, width), y: top - h + place(values[i], values, h) }));
    for (let i = 1; i < at.length; i++) this.page.drawLine({ start: at[i - 1], end: at[i], thickness: 0.9, color: MUTED });
    at.forEach((p, i) => this.page.drawCircle({ ...p, size: 1.5, color: points[i].out ? WARN : MUTED }));
  }

  footers() {
    this.pages.forEach((page, i) => {
      const right = `Seite ${i + 1} von ${this.pages.length}`;
      page.drawText(LEGAL, { x: X, y: 28, size: 7.5, font: this.regular, color: MUTED });
      page.drawText(right, { x: X + WIDTH - this.width(right, 7.5, this.regular), y: 28, size: 7.5, font: this.regular, color: MUTED });
    });
  }
}

function labRow(s) {
  const last = s.points.slice(-MEASUREMENTS).reverse();
  return [
    [{ text: s.parameter, bold: true }, ...(s.unit ? [{ text: s.unit, color: MUTED }] : [])],
    range(last[0]),
    s.points.length > 1 ? { points: s.points } : '',
    [...last.map((p) => ({ text: `${date(p.day)}  ${p.out ? '⚠ ' : ''}${p.sign ? `${p.sign} ` : ''}${num(p.value)}`, color: p.out ? WARN : INK })),
      ...(s.points.length > MEASUREMENTS ? [{ text: `insgesamt ${s.points.length}`, color: MUTED }] : [])],
  ];
}

function labValues(w, c) {
  if (!c.laborwerte.length) w.text('Keine Laborwerte erfasst.', { color: MUTED });
  if (c.laborwerte.length) {
    w.text(`Neueste Messung zuerst, höchstens ${MEASUREMENTS} pro Wert. Die Linie zeigt alle Messungen. Der Referenzbereich gehört zur neuesten Messung, ⚠ richtet sich nach dem Bereich des jeweiligen Befunds.`, { size: 8, color: MUTED });
    const gruppen = [];
    for (const s of c.laborwerte) {
      const title = s.gruppe || 'Weitere Biomarker';
      const last = gruppen[gruppen.length - 1];
      if (last && last.title === title) last.items.push(s);
      else gruppen.push({ title, items: [s] });
    }
    for (const g of gruppen) {
      w.heading(g.title, 10);
      w.table([['Wert', 26], ['Referenz', 20], ['Verlauf', 20], ['Messungen', 34]], g.items.map(labRow));
    }
  }
  if (c.labor_ohne_datum) w.text(c.labor_ohne_datum === 1 ? '1 Wert ohne gültiges Datum fehlt hier.' : `${c.labor_ohne_datum} Werte ohne gültiges Datum fehlen hier.`, { size: 8, color: MUTED });
}

function medication(w, c) {
  if (!c.medikamente.length && !c.berichtsmedikamente.length) w.text('Keine Medikamente erfasst.', { color: MUTED });
  if (c.medikamente.length) {
    w.heading('Selbst erfasste Einnahmen', 10);
    w.table([['Präparat', 26], ['Letzte Dosis', 16], ['Seit', 13], ['Letzte Einnahme', 14], ['Einnahmen', 12], ['Ø Verträglichkeit (1–5)', 19]],
      c.medikamente.map((m) => [m.medication, m.dosis || '–', date(m.von), date(m.bis), String(m.anzahl), String(m.vertraeglichkeit ?? '–')]));
  }
  if (c.berichtsmedikamente.length) {
    w.heading('Aus Arztberichten', 10);
    w.table([['Präparat', 32], ['Dosis', 22], ['Status', 14], ['Quelle', 32]],
      c.berichtsmedikamente.map((m) => [m.name, m.dose || '–', m.status, `${m.quelle || 'Bericht'}${m.quelle_tag ? `, ${date(m.quelle_tag)}` : ''}`]));
  }
}

function thyroid(w, { tage, bereich: b }) {
  w.table([['Datum', 20], ['TSH (mU/l)', 20], ['fT4 (pmol/l)', 40], ['Index', 20]],
    tage.map((t) => [date(t.day), num(t.tsh_wert), `${num(t.ft4_wert)}${t.ft4_original ? ` (umgerechnet aus ${t.ft4_original})` : ''}`, num(t.index, 2)]));
  w.text(`Forschungskennzahl, keine Diagnose. Vom Portal berechnet, nicht vom Labor: ln(TSH) + 0,1345 × fT4, nur aus Werten vom selben Tag. Vergleichsbereich der Originalstudie ${num(b.low, 2)} bis ${num(b.high, 2)} (Mittel ± 2 Standardabweichungen), ermittelt bei Personen ohne bekannte Schilddrüsen- oder Hypophysenerkrankung und deshalb bei einer Schilddrüsenerkrankung nur eingeschränkt übertragbar. Quelle: Jostel et al., Clin Endocrinol 2009;71:529–534.`, { size: 8, color: MUTED });
}

// c = Zusammenfassung, schon auf sections begrenzt (limitTo in shares.js). name = Angabe zur Person, freiwillig.
export async function summaryPdf(c, sections, name) {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const [regular, bold] = await Promise.all(FONTS.map((f) => doc.embedFont(f, { subset: true })));
  const w = new Writer(doc, regular, bold);
  const on = (s) => sections.includes(s);

  w.text('Zusammenfassung für den Arzttermin', { size: 17, bold: true, gap: 2 });
  if (name) w.text(name, { size: 11, bold: true, gap: 2 });
  w.text(`Erstellt am ${c.erstellt}`, { color: MUTED, gap: 4 });
  w.rule(INK, 6);
  w.text('Auszug aus einem persönlich geführten Gesundheitsportal, keine ärztliche Beurteilung. Das Portal stellt keine Diagnose. Die Daten stammen aus hochgeladenen Befunden und eigenen Eingaben. Sie sind möglicherweise nicht vollständig, es gelten die Originalbefunde. Einträge mit ⚠ liegen ausserhalb des Referenzbereichs oder sind als Auffälligkeit dokumentiert.', { size: 8, color: MUTED });

  if (on('fragen')) {
    w.heading('Offene Fragen');
    if (c.fragen.length) w.list(c.fragen.map((text) => ({ text })));
    else w.text('Keine offenen Fragen notiert.', { color: MUTED });
  }
  if (on('historie') && c.historie.length) {
    w.heading('Krankheitshistorie');
    const bloecke = [];
    for (const h of c.historie) {
      const last = bloecke[bloecke.length - 1];
      if (last && last.block === h.block) last.items.push(h);
      else bloecke.push({ block: h.block, datum: h.datum, quelle: h.quelle, items: [h] });
    }
    w.table([['Datum', 14], ['Art', 12], ['Bezeichnung', 32], ['Beginn', 11], ['Ende', 11], ['Quelle', 20]],
      bloecke.flatMap((b) => b.items.map((h, i) => [
        i ? '' : (b.datum || 'ohne Datum'),
        h.art,
        [{ text: `${h.name}${h.status ? ` (${h.status})` : ''}` }, ...(h.notiz ? [{ text: h.notiz, color: MUTED }] : [])],
        h.beginn || '–',
        h.ende || '–',
        i ? '' : (b.quelle || 'selbst eingetragen'),
      ])));
  }
  if (on('medikamente')) {
    w.heading('Medikamente');
    medication(w, c);
  }
  if (on('auffaellig')) {
    w.heading('Auffälligkeiten und Ausreisser');
    if (c.ausreisser.length) w.list(c.ausreisser.map((a) => ({ text: `${date(a.day)} · ⚠ ${a.typ}: ${a.text}` })));
    else w.text('Keine Ausreisser oder Auffälligkeiten in dieser Auswahl.', { color: MUTED });
  }
  if (on('labor')) {
    w.heading('Laborwerte im Verlauf');
    labValues(w, c);
  }
  if (on('schilddruese') && c.schilddruese.tage.length) {
    w.heading('Jostel-TSH-Index (eigene Auswertung)');
    thyroid(w, c.schilddruese);
  }
  if (on('zeitachse')) {
    w.heading('Zeitachse');
    if (c.zeitachse.length) {
      w.table([['Datum', 14], ['Eintrag', 86]], c.zeitachse.map((e) => [date(e.day),
        [{ text: `${e.titel}${e.ausreisser ? '  ⚠ Auffällig' : ''}`, bold: true, color: e.ausreisser ? WARN : INK }, ...(e.details ? [{ text: e.details }] : [])]]));
    } else w.text('Keine Einträge in dieser Auswahl.', { color: MUTED });
  }
  w.footers();
  return doc;
}
