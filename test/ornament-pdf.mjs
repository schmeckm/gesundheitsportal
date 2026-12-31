// Baut ein PDF im Aufbau des Ornament-Exports. Alle Inhalte in den Tests sind erfunden.
// lines: [x, y, Schriftgrad, Text][] je Seite. Text wird als Unicode abgelegt, ohne eingebettete Schrift.
const hex = (s) => [...s].map((c) => c.codePointAt(0).toString(16).padStart(4, '0')).join('');

export function makePdf(pages) {
  const objs = [];
  const add = (body) => objs.push(body); // Objektnummer = Position + 1
  const stream = (s) => `<< /Length ${Buffer.byteLength(s)} >>\nstream\n${s}\nendstream`;
  add('<< /Type /Catalog /Pages 2 0 R >>');
  add(`<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${7 + i * 2} 0 R`).join(' ')}] >>`);
  add('<< /Type /Font /Subtype /Type0 /BaseFont /Test /Encoding /Identity-H /DescendantFonts [4 0 R] /ToUnicode 6 0 R >>');
  add('<< /Type /Font /Subtype /CIDFontType2 /BaseFont /Test /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor 5 0 R /DW 500 >>');
  add('<< /Type /FontDescriptor /FontName /Test /Flags 4 /FontBBox [0 0 1000 1000] /ItalicAngle 0 /Ascent 800 /Descent -200 /CapHeight 700 /StemV 80 >>');
  add(stream('/CIDInit /ProcSet findresource begin 12 dict begin begincmap /CMapName /T def /CMapType 2 def 1 begincodespacerange <0000> <FFFF> endcodespacerange 1 beginbfrange <0000> <FFFF> <0000> endbfrange endcmap end end'));
  pages.forEach((lines, i) => {
    add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F 3 0 R >> >> /Contents ${8 + i * 2} 0 R >>`);
    add(stream(lines.map(([x, y, size, t]) => `BT /F ${size} Tf 1 0 0 1 ${x} ${y} Tm <${hex(t)}> Tj ET`).join('\n')));
  });
  let out = '%PDF-1.4\n';
  const offsets = objs.map((o, i) => { const at = Buffer.byteLength(out); out += `${i + 1} 0 obj\n${o}\nendobj\n`; return at; });
  const xref = Buffer.byteLength(out);
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  return Buffer.from(`${out}trailer << /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
}

// reports: { day: 'TT.MM.JJJJ', lab, rows: [[Name, Ergebnis, Einheit, Bereich]], count?, breakAt?, orphan? }
// breakAt: Seitenumbruch vor dieser Zeile (0 = gleich nach dem Titel). orphan: Kopfzeile steht zusätzlich einsam am Ende der Seite davor.
export function ornamentPdf(reports) {
  const pages = [[[330, 800, 10, 'https://ornament.health'], [35, 760, 16, 'Übersicht der Biomarker'], [35, 740, 10, 'Geschlecht:'], [160, 740, 10, 'Weiblich']]];
  let y = 700;
  const put = (x, size, t, dy = 0) => pages.at(-1).push([x, y - dy, size, t]);
  const next = () => { pages.at(-1).push([548, 12, 8, `${pages.length}/9`]); pages.push([]); y = 788; };
  const columns = () => { ['BIOMARKER', 'ERGEBNIS', 'EINHEITEN', 'REF.-BEREICH'].forEach((c, i) => put([35, 258, 362, 443][i], 7.8, c)); y -= 26; };
  for (const r of reports) {
    const head = `${r.day}, ${r.lab || 'Labor nicht angegeben'}`;
    if (r.orphan) { put(35, 10.2, head); next(); }
    put(35, 10.2, head); y -= 20;
    const n = r.count ?? r.rows.length;
    put(35, 13.2, n > 1 ? `${r.rows[0][0]} u.a.` : r.rows[0][0]);
    if (n > 1) put(320, 10.2, String(n));
    y -= 29;
    if (r.breakAt !== 0) columns();
    r.rows.forEach((cells, i) => {
      if (i === r.breakAt || y < 60) { next(); columns(); }
      // "|" steht für einen Zeilenumbruch in der Zelle
      cells.forEach((c, k) => c.split('|').forEach((part, l) => put([35, 258, 362, 443][k], 10.2, part, l * 13)));
      y -= 39;
    });
  }
  put(35, 10, '* Ergebnis außerhalb des Referenzbereichs'); y -= 20;
  put(35, 10, 'Dieses Dokument ist kein Labortest.');
  return makePdf(pages);
}
