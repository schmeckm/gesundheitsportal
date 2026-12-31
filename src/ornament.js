// Liest den PDF-Export «Übersicht der Biomarker» der App Ornament ohne KI, nur über die Position der Texte.
import { getDocumentProxy } from 'unpdf';
import { isDay } from './trends.js';
import { portalName } from './names.js';

export class OrnamentError extends Error {}

const COLUMNS = ['BIOMARKER', 'ERGEBNIS', 'EINHEITEN', 'REF.-BEREICH'];
const HEAD = /^(\d{2})\.(\d{2})\.(\d{4}),\s*(.*)$/;
const TITLE_SIZE = 12; // Überschrift eines Befunds ist grösser gesetzt als der übrige Text

// Text einer Seite als Zeilen von oben nach unten
async function pageLines(page) {
  const { items } = await page.getTextContent();
  const lines = [];
  const sorted = items.filter((i) => i.str?.trim())
    .map((i) => ({ x: i.transform[4], y: i.transform[5], size: i.height, text: i.str.trim() }))
    .sort((a, b) => b.y - a.y || a.x - b.x);
  for (const i of sorted) {
    const line = lines.at(-1);
    if (line && line.y - i.y < 3) line.items.push(i);
    else lines.push({ y: i.y, items: [i] });
  }
  for (const l of lines) l.items.sort((a, b) => a.x - b.x);
  return lines;
}

function rowsFromLines(pages) {
  const reports = [];
  let cols = null;
  let cur = null;
  let row = null;
  let closed = false;
  for (const { nr, lines } of pages) {
    for (const { items } of lines) {
      const text = items.map((i) => i.text).join(' ');
      if (closed || /^\d+\s*\/\s*\d+$/.test(text)) continue;
      if (COLUMNS.every((c, n) => items[n]?.text === c)) { cols = items.map((i) => i.x); row = null; continue; }
      const head = items.length === 1 && text.match(HEAD);
      if (head) {
        // Am Seitenende steht der Kopf manchmal allein und wird auf der nächsten Seite wiederholt
        if (cur && !cur.rows.length && !cur.title && cur.head === text) reports.pop();
        cur = { head: text, day: `${head[3]}-${head[2]}-${head[1]}`, lab: head[4], title: '', page: nr, rows: [] };
        reports.push(cur);
        row = null;
        continue;
      }
      if (!cur) continue;
      if (/^\*\s*Ergebnis außerhalb/.test(text)) { closed = true; continue; }
      if (items[0].size > TITLE_SIZE) { cur.title = `${cur.title} ${text}`.trim(); continue; }
      if (!cur.title) { cur.lab = `${cur.lab} ${text}`.trim(); continue; }
      if (!cols) throw new OrnamentError('Spalten nicht gefunden');
      const cells = ['', '', '', ''];
      for (const i of items) {
        const c = cols.findLastIndex((x) => x <= i.x + 3);
        cells[Math.max(c, 0)] = `${cells[Math.max(c, 0)]} ${i.text}`.trim();
      }
      if (cells[1]) cur.rows.push(row = cells);
      // Zeile ohne Ergebnis: Fortsetzung von Name, Einheit oder Bereich
      else if (row) cells.forEach((c, n) => { if (c) row[n] = `${row[n]} ${c}`.trim(); });
      else cur.lost = true;
    }
  }
  return reports;
}

const NUMBER = /^\d+(?:[.,]\d+)?(?:e[+-]?\d+)?$/i;
const number = (s) => (NUMBER.test(s) ? String(Number(s.replace(',', '.'))) : null);
const WORDS = { negative: 'negativ', positive: 'positiv', undetected: 'nicht nachweisbar', detected: 'nachweisbar' };
const word = (s) => WORDS[s.toLowerCase()] || s;

function readRow([name, result, unitText, refText]) {
  const starred = result.endsWith('*');
  const raw = result.replace(/\s*\*$/, '');
  const value = number(raw) ?? word(raw);
  const hints = [];

  let unit = /^[—–-]?$/.test(unitText) ? '' : unitText;
  // «×100%» heisst bei Ornament: Verhältniszahl. Der pH-Wert hat gar keine Einheit.
  if (unit.replace(/\s/g, '') === '×100%' || (unit === '%' && /^pH/.test(name))) {
    hints.push(`Einheit in Ornament: ${unit}`);
    unit = '';
  }

  let low = '';
  let high = '';
  const range = refText.split(/\s+[−–-]\s+/);
  const limit = refText.match(/^([<>≤≥])\s*(\S+)$/);
  if (range.length === 2 && range.every((r) => number(r) != null)) [low, high] = range.map(number);
  else if (limit && number(limit[2]) != null) { if (/[<≤]/.test(limit[1])) high = number(limit[2]); else low = number(limit[2]); }
  else if (refText && !/^[—–-]$/.test(refText)) hints.push(`Referenz in Ornament: ${word(refText)}`);

  // Ornament rechnet mit ungerundeten Grenzen, deshalb kann ein Wert genau auf der Grenze einen Stern haben
  const v = Number(value);
  const outside = (low && v < Number(low)) || (high && v > Number(high));
  if (starred && !outside) hints.push('In Ornament als ausserhalb markiert');
  return { name, starred, value, unit, ref_low: low, ref_high: high, hint: hints.join('. ') };
}

// null, wenn die Datei kein Ornament-Export ist. Sonst ein Entwurf je Befund, im Format der Prüfansicht.
export async function readOrnament(buffer) {
  let pdf;
  try {
    pdf = await getDocumentProxy(new Uint8Array(buffer));
  } catch {
    return null; // kein lesbares PDF
  }
  try {
    const first = await pageLines(await pdf.getPage(1)).catch(() => []);
    const intro = first.map((l) => l.items.map((i) => i.text).join(' ')).join('\n');
    if (!/ornament\.health/i.test(intro) || !/Übersicht der Biomarker/.test(intro)) return null;

    let reports;
    try {
      const pages = [];
      for (let nr = 1; nr <= pdf.numPages; nr++) pages.push({ nr, lines: await pageLines(await pdf.getPage(nr)) });
      reports = rowsFromLines(pages);
    } catch {
      reports = [];
    }
    if (!reports.length || reports.some((r) => !isDay(r.day))) {
      throw new OrnamentError('Das ist ein Export aus Ornament, aber der Aufbau ist unbekannt. Es wurde nichts übernommen.');
    }
    return reports.map(toReport);
  } finally {
    await pdf.loadingTask.destroy();
  }
}

function toReport(r) {
  const rows = r.rows.map(readRow);
  const expected = Number(r.title.match(/u\.\s?a\.\s*(\d+)$/)?.[1] ?? 1);
  const lab = r.lab === 'Labor nicht angegeben' ? '' : r.lab;
  const complete = rows.length === expected && !r.lost;
  return {
    page: r.page,
    // Derselbe Befund in einem späteren Export hat denselben Inhalt, auch wenn die Datei neu ist
    content: JSON.stringify([r.day, r.lab, r.rows]),
    draft: {
      doc_date: r.day, provider: lab, lab, doc_type: 'Laborbefund', notes: 'Aus Ornament importiert. Die Referenzbereiche stammen von Ornament, nicht vom Labor.', findings: [],
      warning: complete ? '' : `Ornament nennt ${expected === 1 ? '1 Wert' : `${expected} Werte`}, gelesen wurden ${rows.length}. Bitte mit dem Original vergleichen.`,
      values: rows.map((v, i) => ({
        orig: i, parameter: portalName(v.name), value: v.value, value_text: '', unit: v.unit, ref_low: v.ref_low, ref_high: v.ref_high,
        measured_on: r.day, removed: false, keep: false, hint: v.hint,
      })),
    },
  };
}
