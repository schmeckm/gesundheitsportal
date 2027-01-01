import React, { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Upload, Mail, ClipboardCheck, Trash2, Undo2, Plus, X, ZoomIn, ZoomOut, ExternalLink, Check } from 'lucide-react';
import { api, post, put, fmtDate } from './api.js';
import { Card } from './cards-a.jsx';
import { LoeschDialog, docName, werte } from './cards-b.jsx';
import { Vorschlaege } from './suggestions.jsx';
import { dueOf } from './due.js';
import { sortPages, movePage, fitPages, total, MAX_PAGES_BYTES } from './pages.js';
import './review.css';

const befunde = (n) => (n === 1 ? '1 Befund' : `${n} Befunde`);
const eintraege = (n) => (n === 1 ? '1 Eintrag' : `${n} Einträge`);
export const UNREAD = 'gespeichert, aber ohne Zustimmung nicht von der KI gelesen. Bitte die Werte von Hand eintragen';
const MAX_BYTES = 25 * 1024 * 1024;

// ---- Befunde hochladen und Liste der noch nicht geprüften ----
// initialFiles und onBusy: für die Seite «Hinzufügen», wo die Dateien schon gewählt sind
export function Befund({ refreshKey, onDone, onReview, onGmail, onOrnament, initialFiles = [], onBusy }) {
  const [files, setFiles] = useState(initialFiles);
  const [asPages, setAsPages] = useState(false); // alle Dateien sind Seiten eines Befunds
  const [items, setItems] = useState([]); // { name, state, text }
  const [busy, setBusy] = useState(false);
  const input = useRef(null);

  // Warnen, solange noch Dateien warten: Beim Schliessen der Seite gingen sie verloren
  useEffect(() => { onBusy?.(busy); }, [busy]);
  useEffect(() => {
    if (!busy) return undefined;
    const warn = (e) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [busy]);

  // Anfangs nach Dateiname, das entspricht meistens der Reihenfolge der Aufnahmen. Später ergänzte Seiten kommen ans Ende.
  function togglePages(on) {
    if (on) setFiles(sortPages(files));
    setAsPages(on);
  }
  function addPages(e) {
    const more = [...e.target.files];
    e.target.value = '';
    if (!more.length) return;
    setFiles([...(asPages ? files : sortPages(files)), ...more]);
    setAsPages(true);
  }
  const removePage = (i) => {
    const rest = files.filter((_, n) => n !== i);
    setFiles(rest);
    if (rest.length < 2) setAsPages(false);
  };

  async function uploadPages() {
    setBusy(true);
    const name = `${files[0].name} und ${files.length === 2 ? '1 weitere Seite' : `${files.length - 1} weitere Seiten`}`;
    const set = (state, text) => setItems([{ name, state, text }]);
    set('busy', 'wird gelesen …');
    let keep = false;
    try {
      const pages = await fitPages(files);
      if (total(pages) > MAX_PAGES_BYTES) throw new Error('Die Seiten sind zusammen grösser als 22 MB.');
      const fd = new FormData();
      for (const p of pages) fd.append('files', p);
      const r = await api('/api/documents/pages', { method: 'POST', body: fd });
      set('done', r.unread ? UNREAD : `als ein Befund gelesen, ${werte(r.values)}${r.suggestions ? ` und ${eintraege(r.suggestions)} aus dem Bericht` : ''} erkannt, bitte prüfen`);
    } catch (e) {
      const d = e.data?.duplicate;
      if (d) set('dup', `Schon vorhanden (${d.doc_date ? `Befund vom ${fmtDate(d.doc_date)}` : d.filename}), nicht nochmal gelesen`);
      else set('error', `Fehler: ${e.message}`);
      keep = !d; // Auswahl und Reihenfolge für einen neuen Versuch behalten
    }
    onDone();
    if (!keep) {
      setFiles([]);
      setAsPages(false);
      if (input.current) input.current.value = '';
    }
    setBusy(false);
  }

  async function upload() {
    if (asPages) return uploadPages();
    setBusy(true);
    const set = (i, state, text) => setItems((xs) => xs.map((x, n) => (n === i ? { ...x, state, text } : x)));
    setItems(files.map((f) => ({ name: f.name, state: 'wait', text: 'wartet' })));
    let fromOrnament = false;
    // Nacheinander, damit ein Fehler nur diese eine Datei trifft
    for (const [i, file] of files.entries()) {
      if (file.size > MAX_BYTES) { set(i, 'error', 'Die Datei ist grösser als 25 MB.'); continue; }
      set(i, 'busy', 'wird gelesen …');
      const fd = new FormData();
      fd.append('file', file);
      try {
        const r = await api('/api/documents', { method: 'POST', body: fd });
        if (r.unread) set(i, 'done', UNREAD);
        else if (!r.ornament) set(i, 'done', `${werte(r.values)}${r.suggestions ? ` und ${eintraege(r.suggestions)} aus dem Bericht` : ''} erkannt, bitte prüfen`);
        else if (!r.documents) set(i, 'dup', 'Alle Befunde aus diesem Ornament-Export sind schon vorhanden');
        else {
          set(i, 'done', `Ornament-Export: ${befunde(r.documents)}, ${werte(r.values)}${r.skipped ? `, ${befunde(r.skipped)} schon vorhanden` : ''}`);
          fromOrnament = true;
        }
      } catch (e) {
        const d = e.data?.duplicate;
        if (d) set(i, 'dup', `Schon vorhanden (${d.doc_date ? `Befund vom ${fmtDate(d.doc_date)}` : d.filename}), nicht nochmal gelesen`);
        else set(i, 'error', `Fehler: ${e.message}`);
        if (e.status === 401) break;
      }
      onDone();
    }
    setFiles([]);
    if (input.current) input.current.value = '';
    setBusy(false);
    if (fromOrnament) onOrnament();
  }

  return (
    <Card title="Befunde hochladen" icon={<Upload size={16} />}>
      <p className="small muted hint">PDF, JPG oder PNG, auch mehrere auf einmal. Fotos mehrerer Seiten lassen sich zu einem Befund zusammenfassen. Den PDF-Export aus Ornament liest das Portal ohne KI ein. Die erkannten Werte zählen erst, wenn du sie geprüft hast.</p>
      <div className="row">
        {files.length > 0 && initialFiles.length > 0
          ? <span className="small chosen">{files.map((f) => f.name).join(', ')}</span>
          : <input ref={input} hidden={asPages} type="file" multiple aria-label="Befunde auswählen" accept="application/pdf,image/jpeg,image/png" disabled={busy} onChange={(e) => { setFiles([...e.target.files]); setAsPages(false); setItems([]); }} />}
      </div>
      {files.length > 1 && (
        <fieldset className="page-mode" disabled={busy}>
          <legend className="sr-only">Wie gehören die Dateien zusammen?</legend>
          <label><input type="radio" name="page-mode" checked={!asPages} onChange={() => togglePages(false)} /> Jede Datei ist ein eigener Befund</label>
          <label><input type="radio" name="page-mode" checked={asPages} onChange={() => togglePages(true)} /> Alle Dateien sind Seiten eines Befunds</label>
        </fieldset>
      )}
      {asPages && <Seiten files={files} disabled={busy} onMove={(i, step) => setFiles(movePage(files, i, step))} onRemove={removePage} />}
      <div className="row">
        <button className="btn primary" onClick={upload} disabled={!files.length || busy}>{asPages ? `${files.length} Seiten als einen Befund einlesen` : files.length > 1 ? `${files.length} Befunde einlesen` : 'Einlesen'}</button>
        {files.length > 0 && (
          <label className={`btn page-add${busy ? ' off' : ''}`}><Plus size={15} /> Weitere Seite
            <input className="sr-only" type="file" multiple accept="application/pdf,image/jpeg,image/png" disabled={busy} onChange={addPages} /></label>
        )}
        {onGmail && <button className="btn" onClick={onGmail} disabled={busy}><Mail size={15} /> Aus Gmail importieren</button>}
      </div>
      <div role="status">
        {items.length > 0 && (
          <ul className="upload-list small">
            {items.map((x, i) => <li key={i} className={x.state}><span>{x.name}</span> <span>{x.text}</span></li>)}
          </ul>
        )}
        {busy && <p className="small muted">Das kann pro Befund etwas dauern. Bitte Seite offen lassen.</p>}
      </div>
      <ZuPruefen refreshKey={refreshKey} onReview={onReview} onOrnament={onOrnament} />
    </Card>
  );
}

// ---- Seiten eines Befunds in die richtige Reihenfolge bringen ----
// ---- Eingelesene Befunde, deren Werte noch nicht bestätigt sind. Ohne solche erscheint nichts. ----
export function ZuPruefen({ refreshKey, onReview, onOrnament }) {
  const [open, setOpen] = useState([]);
  useEffect(() => {
    api('/api/documents').then((ds) => setOpen(ds.filter((d) => d.status === 'review'))).catch(() => {});
  }, [refreshKey]);
  if (!open.length) return null;
  const exported = open.filter((d) => d.origin === 'ornament');
  const single = open.filter((d) => d.origin !== 'ornament');
  return (
    <div className="review-open">
      <h3>Noch zu prüfen</h3>
      {exported.length > 0 && (
        <div className="doc-line">
          <span className="doc-name">Aus Ornament <span className="muted small">{befunde(exported.length)}</span></span>
          <button className="btn" onClick={onOrnament}>Vorschau öffnen</button>
        </div>
      )}
      {single.map((d) => (
        <div key={d.id} className="doc-line">
          <span className="doc-name">{docName(d)} <span className="muted small">{d.filename}, {werte(d.value_count)}</span></span>
          <button className="btn" onClick={() => onReview(d.id)} aria-label={`${docName(d)} prüfen`}>Prüfen</button>
        </div>
      ))}
      {single.length > 1 && <button className="btn primary" onClick={() => onReview(single[0].id)}><ClipboardCheck size={15} /> Alle {single.length} nacheinander prüfen</button>}
    </div>
  );
}

function Seiten({ files, disabled, onMove, onRemove }) {
  return (
    <ol className="pages-list">
      {files.map((f, i) => (
        <li key={`${f.name}-${f.size}-${f.lastModified}`}>
          <Miniatur file={f} />
          <span className="page-name"><b>Seite {i + 1}</b> <span className="muted small">{f.name}</span></span>
          <button type="button" className="icon-btn plain" disabled={disabled || i === 0} onClick={() => onMove(i, -1)} aria-label={`Seite ${i + 1} nach oben`} title="Nach oben"><ArrowUp size={18} /></button>
          <button type="button" className="icon-btn plain" disabled={disabled || i === files.length - 1} onClick={() => onMove(i, 1)} aria-label={`Seite ${i + 1} nach unten`} title="Nach unten"><ArrowDown size={18} /></button>
          <button type="button" className="icon-btn" disabled={disabled} onClick={() => onRemove(i)} aria-label={`Seite ${i + 1} entfernen`} title="Entfernen"><X size={18} /></button>
        </li>
      ))}
    </ol>
  );
}

function Miniatur({ file }) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    if (!file.type.startsWith('image/')) return undefined;
    const url = URL.createObjectURL(file);
    setSrc(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  return src ? <img src={src} alt="" /> : <span className="page-pdf">PDF</span>;
}

const isNumber = (s) => /^\s*[+-]?\d+([.,]\d+)?\s*$/.test(s);
const toNumber = (s) => (isNumber(s) ? Number(s.trim().replace(',', '.')) : null);
function outside(v) {
  const [x, lo, hi] = [v.value, v.ref_low, v.ref_high].map(toNumber);
  return x != null && ((lo != null && x < lo) || (hi != null && x > hi));
}

// ---- Original mit Zoom, auch für die Detailansicht. Ohne mime lädt der Befund noch. ----
export function Original({ id, mime, page }) {
  const [zoom, setZoom] = useState(false);
  const src = `/api/documents/${id}/file${page ? `#page=${page}` : ''}`;
  return (
    <>
      <div className="review-tools">
        {mime && mime !== 'application/pdf' && (
          <button className="btn" onClick={() => setZoom(!zoom)}>{zoom ? <ZoomOut size={15} /> : <ZoomIn size={15} />} {zoom ? 'Ganze Breite' : 'Vergrössern'}</button>
        )}
        <a className="btn" href={src} target="_blank" rel="noreferrer"><ExternalLink size={15} /> In neuem Tab</a>
      </div>
      {mime && (mime === 'application/pdf'
        ? <iframe src={src} title="Original des Befunds" />
        : <div className="review-image"><img src={src} alt="Original des Befunds" className={zoom ? 'zoom' : ''} /></div>)}
    </>
  );
}

// ---- Prüfansicht über alle offenen Befunde, beginnend mit startId ----
// single: nur diesen einen, danach zurück zur Ornament-Vorschau
export function Pruefen({ startId, single, onChange, onClose }) {
  const [queue, setQueue] = useState(null);
  const [pos, setPos] = useState(0);
  const [error, setError] = useState('');

  useEffect(() => {
    api('/api/documents').then((ds) => {
      const ids = ds.filter((d) => !single && d.status === 'review' && d.origin !== 'ornament' && d.id !== startId).map((d) => d.id);
      setQueue([startId, ...ids]);
    }).catch((e) => setError(e.message));
  }, []);

  function next() {
    onChange();
    if (pos + 1 < queue.length) setPos(pos + 1);
    else onClose();
  }

  if (error) return <div className="alert" role="alert">Fehler: {error}</div>;
  if (!queue) return null;
  return <PruefDialog key={queue[pos]} id={queue[pos]} nr={pos + 1} total={queue.length} onNext={next} onClose={() => { onChange(); onClose(); }} />;
}

function PruefDialog({ id, nr, total, onNext, onClose }) {
  const ref = useRef(null);
  const [doc, setDoc] = useState(null);
  const [draft, setDraft] = useState(null);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [problems, setProblems] = useState([]);
  const [discard, setDiscard] = useState(false);
  const [names, setNames] = useState([]);

  useEffect(() => {
    ref.current.showModal();
    api(`/api/documents/${id}/review`).then((d) => { setDoc(d); setDraft(d.draft); }).catch((e) => setError(e.message));
    api('/api/parameters').then(setNames).catch(() => {});
  }, []);

  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (e) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  // Zur ersten Stelle springen, an der etwas fehlt
  useEffect(() => { if (error && problems.length) ref.current.querySelector('[aria-invalid=true]')?.focus(); }, [error]);

  const change = (d) => { setDraft(d); setDirty(true); };
  const setField = (k) => (e) => change({ ...draft, [k]: e.target.value });
  const setValue = (i, patch) => {
    change({ ...draft, values: draft.values.map((v, n) => (n === i ? { ...v, ...patch } : v)) });
    setProblems((ps) => ps.filter((p) => p.row !== i || !(p.field in patch || patch.removed)));
  };
  // Werte mit dem bisherigen Befunddatum oder ohne Datum ziehen mit
  const setDocDate = (e) => {
    const day = e.target.value;
    change({ ...draft, doc_date: day, values: draft.values.map((v) => (!v.measured_on || v.measured_on === draft.doc_date ? { ...v, measured_on: day, known: false, others: [], removed: v.removed && !v.known } : v)) });
    setProblems([]);
  };
  const setFinding = (i, patch) => change({ ...draft, findings: draft.findings.map((f, n) => (n === i ? { ...f, ...patch } : f)) });
  const setSuggestion = (i, patch) => {
    change({ ...draft, suggestions: draft.suggestions.map((s, n) => (n === i ? { ...s, ...patch } : s)) });
    setProblems((ps) => ps.filter((p) => p.item !== i));
  };
  const takeAll = (kind) => {
    change({ ...draft, suggestions: draft.suggestions.map((s) => (s.kind === kind && s.take == null ? { ...s, take: true } : s)) });
    setProblems((ps) => ps.filter((p) => p.item == null));
  };
  const addValue = () => change({ ...draft, values: [...draft.values, { orig: null, parameter: '', value: '', value_text: '', unit: '', ref_low: '', ref_high: '', measured_on: draft.doc_date, removed: false }] });

  // Später weiter: Korrekturen bleiben beim Befund gespeichert
  async function later() {
    if (busy) return;
    if (!dirty || !draft) return onClose();
    setBusy(true);
    try {
      await put(`/api/documents/${id}/review`, draft);
      onClose();
    } catch (e) {
      setError(`Zwischenspeichern hat nicht geklappt: ${e.message}`);
      setBusy(false);
    }
  }

  async function confirm() {
    setBusy(true);
    setError('');
    try {
      await post(`/api/documents/${id}/confirm`, { ...draft, suggestions: draft.suggestions.map((s) => ({ ...s, due: dueOf(s, draft.doc_date) })) });
      onNext();
    } catch (e) {
      setError(e.message);
      setProblems(e.data?.problems || []);
      setBusy(false);
    }
  }

  const problemOf = (row, field) => problems.find((p) => p.row === row && p.field === field);
  const kept = draft ? draft.values.filter((v) => !v.removed).length : 0;
  const taken = draft ? draft.suggestions.filter((s) => s.take).length : 0;
  const known = draft ? draft.values.filter((v) => v.known && v.removed).length : 0;
  const differing = draft ? draft.values.filter((v) => v.others?.length && !v.removed).length : 0;

  return (
    <dialog ref={ref} className="dialog review" aria-labelledby="pruef-titel" onCancel={(e) => { if (e.target === ref.current) { e.preventDefault(); later(); } }}>
      {discard && (
        <LoeschDialog
          title="Diesen Befund verwerfen?"
          items={[{ id, text: `${doc?.filename} (${werte(draft?.values.length || 0)}, noch nicht übernommen)` }]}
          note="Gelöscht werden der Scan und die erkannten Werte. Das lässt sich nicht rückgängig machen."
          onConfirm={() => post('/api/documents/delete', { ids: [id] }).then((r) => { if (r.failed) throw new Error('Der Scan konnte nicht entfernt werden.'); onNext(); })}
          onClose={() => setDiscard(false)}
        />
      )}
      <header className="review-head">
        <div>
          <h3 id="pruef-titel">Befund prüfen{total > 1 ? ` (${nr} von ${total})` : ''}</h3>
          <div className="muted small">{doc?.filename}</div>
        </div>
        <button className="icon-btn plain" onClick={later} disabled={busy} aria-label="Schliessen, später weiter prüfen" title="Später weiter"><X size={20} /></button>
      </header>

      <div className="review-body">
        <section className="review-original" aria-label="Original">
          <Original id={id} mime={doc?.mime} page={doc?.page} />
        </section>

        <section className="review-values" aria-label="Erkannte Werte">
          {!draft && !error && <p className="muted">Lade …</p>}
          {draft && (
            <>
              <div className="review-meta">
                <label className="field"><span>Datum des Befunds</span><input className="input" type="date" value={draft.doc_date} aria-invalid={!!problemOf(null, 'doc_date')} onChange={setDocDate} /></label>
                <label className="field"><span>Art</span>
                  <select className="input" value={draft.doc_type} onChange={setField('doc_type')}>
                    {['Laborbefund', 'Attest', 'Arztbrief', 'Impfausweis', 'Sonstiges'].map((t) => <option key={t}>{t}</option>)}
                  </select>
                </label>
                <label className="field"><span>Praxis</span><input className="input" value={draft.provider} onChange={setField('provider')} /></label>
                <label className="field"><span>Labor</span><input className="input" value={draft.lab} onChange={setField('lab')} /></label>
              </div>

              {known > 0 && (
                <div className="review-note">
                  <span>{known === 1 ? '1 Wert steht' : `${known} Werte stehen`} mit gleichem Datum schon im Verlauf und {known === 1 ? 'zählt' : 'zählen'} nur einmal.</span>
                </div>
              )}

              {differing > 0 && (
                <div className="review-note">
                  <span>{differing === 1 ? 'Bei 1 Wert steht' : `Bei ${differing} Werten steht`} am selben Tag schon ein anderes Ergebnis. War es eine zweite Messung, lass beide stehen. Sonst streiche den falschen Wert hier oder unter «Dokumente».</span>
                </div>
              )}
              {draft.warning && <div className="review-note"><span>{draft.warning}</span></div>}

              {draft.values.length > 0 ? (
                <div className="review-rows">
                  <div className="review-row review-cols" aria-hidden="true"><span>Name</span><span>Wert</span><span>Einheit</span><span>Ref. von</span><span>Ref. bis</span><span>Datum</span><span /></div>
                  {draft.values.map((v, i) => {
                    const label = v.parameter || `Wert ${i + 1}`;
                    const mine = problems.filter((p) => p.row === i);
                    const cell = (field, name, extra = {}) => (
                      <input
                        className={`input f-${field}`} aria-label={`${name}, ${label}`} placeholder={name} value={v[field]} disabled={v.removed}
                        aria-invalid={!!problemOf(i, field)}
                        onChange={(e) => setValue(i, { [field]: e.target.value, ...(['parameter', 'value', 'measured_on'].includes(field) && { known: false, others: [] }) })} {...extra}
                      />
                    );
                    return (
                      <div key={i} className={`review-row${v.removed ? ' removed' : ''}`}>
                        {cell('parameter', 'Name', { list: 'review-names' })}
                        {cell('value', 'Wert')}
                        {cell('unit', 'Einheit')}
                        {cell('ref_low', 'Ref. von', { inputMode: 'decimal' })}
                        {cell('ref_high', 'Ref. bis', { inputMode: 'decimal' })}
                        {cell('measured_on', 'Datum', { type: 'date' })}
                        <button className={`icon-btn${v.removed ? ' plain' : ''}`} onClick={() => setValue(i, { removed: !v.removed, keep: v.removed })} aria-label={`${label} ${v.removed ? 'wieder aufnehmen' : 'streichen'}`} title={v.removed ? 'Wieder aufnehmen' : 'Streichen'}>
                          {v.removed ? <Undo2 size={16} /> : <Trash2 size={16} />}
                        </button>
                        <div className="review-hints small">
                          {v.removed ? <span className="muted">{v.known ? 'Doppelt, steht schon im Verlauf' : 'Gestrichen, wird nicht übernommen'}</span> : (
                            <>
                              {mine.map((p, n) => <span key={n} className="bad">{p.text}</span>)}
                              {outside(v) && <span className="out">Ausserhalb der Referenz</span>}
                              {v.known && <span className="dup">Schon im Verlauf</span>}
                              {v.others?.length > 0 && <span className="dup">Am selben Tag schon: {v.others.join(', ')}</span>}
                              {v.hint && <span className="muted">{v.hint}</span>}
                              {v.value.trim() && !isNumber(v.value) && <span className="muted">Keine reine Zahl, erscheint nicht in der Grafik</span>}
                              {v.value_text && v.value_text !== v.value && <span className="muted">Im Original: {v.value_text}</span>}
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                  <datalist id="review-names">{names.map((n) => <option key={n} value={n} />)}</datalist>
                </div>
              ) : draft.doc_type !== 'Impfausweis' && <p className="muted">Keine Werte erkannt.</p>}
              <button className="btn" onClick={addValue}><Plus size={15} /> Fehlenden Wert ergänzen</button>

              <Vorschlaege items={draft.suggestions} docDate={draft.doc_date} problems={problems} onChange={setSuggestion} onTakeAll={takeAll} />

              {draft.findings.length > 0 && (
                <>
                  <h3>Auffälligkeiten aus dem Text</h3>
                  {draft.findings.map((f, i) => (
                    <div key={i} className={`review-finding${f.removed ? ' removed' : ''}`}>
                      <textarea className="input" rows={2} aria-label={`Auffälligkeit ${i + 1}`} value={f.text} disabled={f.removed} onChange={(e) => setFinding(i, { text: e.target.value })} />
                      <button className={`icon-btn${f.removed ? ' plain' : ''}`} onClick={() => setFinding(i, { removed: !f.removed })} aria-label={`Auffälligkeit ${i + 1} ${f.removed ? 'wieder aufnehmen' : 'streichen'}`}>
                        {f.removed ? <Undo2 size={16} /> : <Trash2 size={16} />}
                      </button>
                    </div>
                  ))}
                </>
              )}
              <h3 id="review-notes">Zusammenfassung</h3>
              <textarea className="input review-notes" rows={3} aria-labelledby="review-notes" value={draft.notes} onChange={setField('notes')} />
            </>
          )}
        </section>
      </div>

      <footer className="review-foot">
        {error && <div className="alert" role="alert">{error}</div>}
        <div className="row">
          <button className="btn danger" onClick={() => setDiscard(true)} disabled={busy || !draft}><Trash2 size={15} /> Verwerfen</button>
          <span className="grow" />
          <button className="btn" onClick={later} disabled={busy}>Später weiter</button>
          <button className="btn primary" onClick={confirm} disabled={busy || !draft}><Check size={15} /> {[kept && werte(kept), taken && eintraege(taken)].filter(Boolean).join(' und ') || 'Ohne Werte'} übernehmen</button>
        </div>
      </footer>
    </dialog>
  );
}
