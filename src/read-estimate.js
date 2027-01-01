// Ungefähre Kosten, bevor ein Befund an die KI geht. Die API wird dafür nicht aufgerufen.
// Quelle PDF: https://platform.claude.com/docs/en/build-with-claude/pdf-support
// Quelle Bilder: https://platform.claude.com/docs/en/build-with-claude/vision
import { PDFDocument } from '@cantoo/pdf-lib';
import { costOf, currentModel, PRICES_AS_OF } from './ai-costs.js';
import { EXTRACTION_PROMPT } from './extract.js';

const USER_LINE = 'Extrahiere die Daten aus diesem Dokument.';
// Zeichen durch 3, plus Reserve für die Nachrichtenstruktur. Eher zu hoch als zu tief.
export const PROMPT_TOKENS = Math.ceil((EXTRACTION_PROMPT.length + USER_LINE.length) / 3) + 80;
// Wie der Beispiel-Aufruf in den Einstellungen. Das Nachdenken kann die Ausgabe erhöhen, abgerechnet wird der Verbrauch.
export const OUTPUT_TOKENS = 2_000;
const PDF_IMAGE_TOKENS = 1_568; // Obergrenze je PDF-Seite, Standardauflösung
const PDF_TEXT_TOKENS = 3_000; // oberes Ende der Angabe 1'500–3'000 Text-Tokens je Seite
const PDF_PAGE_TOKENS = PDF_IMAGE_TOKENS + PDF_TEXT_TOKENS;
const PDF_BYTES_PER_PAGE = 20_000; // ohne Seitenzahl: dichte Text-PDFs, Scans werden dadurch eher überschätzt
const MAX_PAGES = 100;
const MAX_BYTES = 25 * 1024 * 1024;
const MIMES = new Set(['application/pdf', 'image/jpeg', 'image/png']);

const highRes = (model) => /claude-(?:haiku|sonnet|opus|fable)-(?:4-[78]|[5-9])/.test(String(model).replace(/-\d{8}$/, ''));
const imageCap = (model) => (highRes(model) ? 4_784 : 1_568);

export function mimeFromName(name) {
  const m = /\.(pdf|jpe?g|png)$/i.exec(String(name || ''));
  if (!m) return null;
  return m[1].toLowerCase() === 'pdf' ? 'application/pdf' : m[1].toLowerCase() === 'png' ? 'image/png' : 'image/jpeg';
}

export function imageTokens(width, height, model) {
  const cap = imageCap(model);
  if (!(width > 0 && height > 0)) return cap;
  return Math.min(cap, Math.ceil(width / 28) * Math.ceil(height / 28));
}

export function pdfPagesFromSize(size) {
  return Math.min(MAX_PAGES, Math.max(1, Math.ceil(Math.max(0, size) / PDF_BYTES_PER_PAGE)));
}

function pngSize(buf) {
  if (buf.length < 24 || buf[0] !== 0x89 || buf[1] !== 0x50 || buf[2] !== 0x4e || buf[3] !== 0x47) return null;
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

function jpegSize(buf) {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  let i = 2;
  while (i < buf.length - 8) {
    if (buf[i] !== 0xff) { i++; continue; }
    const marker = buf[i + 1];
    if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
    if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7)) { i += 2; continue; }
    const len = buf.readUInt16BE(i + 2);
    if (len < 2) return null;
    i += 2 + len;
  }
  return null;
}

export async function inspectDocument(buffer, mime) {
  if (mime === 'application/pdf') {
    try {
      const doc = await PDFDocument.load(buffer, { password: '', updateMetadata: false });
      const pages = doc.getPageCount();
      return pages > 0 ? { pages } : {};
    } catch {
      return {};
    }
  }
  const dim = mime === 'image/png' ? pngSize(buffer) : mime === 'image/jpeg' ? jpegSize(buffer) : null;
  return dim && dim.width > 0 && dim.height > 0 ? dim : {};
}

const asInt = (n, min, max) => (Number.isInteger(n) && n >= min && n <= max ? n : null);

export function cleanFacts(raw) {
  const mime = MIMES.has(raw?.mime) ? raw.mime : mimeFromName(raw?.filename);
  const size = asInt(raw?.size, 1, MAX_BYTES);
  if (!mime || size == null) return null;
  const facts = { mime, size };
  const pages = asInt(raw?.pages, 1, MAX_PAGES);
  const width = asInt(raw?.width, 1, 20_000);
  const height = asInt(raw?.height, 1, 20_000);
  if (pages) facts.pages = pages;
  if (width && height) { facts.width = width; facts.height = height; }
  return facts;
}

// tokens: Eingabe aus Prompt und Dokument, Ausgabe wie beim Beispiel-Aufruf
export function tokensOf(facts, model = currentModel()) {
  let doc = 0;
  let pages = null;
  if (facts.mime === 'application/pdf') {
    pages = facts.pages || pdfPagesFromSize(facts.size);
    doc = pages * PDF_PAGE_TOKENS;
  } else {
    doc = imageTokens(facts.width, facts.height, model);
  }
  return { input_tokens: PROMPT_TOKENS + doc, output_tokens: OUTPUT_TOKENS, pages };
}

export function estimateRead(facts, model = currentModel()) {
  const usage = tokensOf(facts, model);
  const { cost, known } = costOf(model, usage);
  return {
    approximate: true,
    cost,
    known,
    model,
    prices_as_of: PRICES_AS_OF,
    input_tokens: usage.input_tokens,
    output_tokens: usage.output_tokens,
    pages: usage.pages,
  };
}

export function estimateMany(list, model = currentModel()) {
  const parts = list.map((facts) => estimateRead(facts, model));
  return {
    approximate: true,
    cost: parts.reduce((n, p) => n + p.cost, 0),
    known: parts.every((p) => p.known),
    model,
    prices_as_of: PRICES_AS_OF,
    files: parts,
  };
}

export async function estimateStored(buffer, mime, model = currentModel()) {
  return estimateRead({ mime, size: buffer.length, ...(await inspectDocument(buffer, mime)) }, model);
}
