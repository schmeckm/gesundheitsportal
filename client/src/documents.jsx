import React, { useEffect, useRef, useState } from 'react';
import { Trash2, FileDown, CheckCheck, ClipboardCheck, Ban, Loader, X, Pencil, RotateCw, Sparkles } from 'lucide-react';
import { api, post, patch, fmtDate } from './api.js';
import { LoeschDialog, docName, werte } from './cards-b.jsx';
import { Original } from './review.jsx';
import { Vorschau } from './thumbs.jsx';
import { FILTERS, SORTS, arrange, docTitle, uploadDay, shownValue, refStatus, refText } from './doc-list.js';
import { estimateStored } from './read-estimate.js';
import { KostenHinweis } from './read-cost.jsx';
import './documents.css';

const STATUS = {
  pending: ['wird gelesen', Loader],
  review: ['zu prüfen', ClipboardCheck],
  done: ['übernommen', CheckCheck],
  error: ['nicht erkannt', Ban],
};
export function Status({ doc }) {
  const [label, Icon] = STATUS[doc.status] || [doc.status, Ban];
  return <span className={`doc-state small ${doc.status}`}><Icon size={15} aria-hidden="true" /> {label}</span>;
}
const toggled = (set, id) => {
  const next = new Set(set);
  next.has(id) ? next.delete(id) : next.add(id);
  return next;
};

function remembered(key, options) {
  const saved = localStorage.getItem(key);
  return options.some(([id]) => id === saved) ? saved : options[0][0];
}

// ---- Liste mit Vorschaubild, Filter, Sortierung und Auswahl ----
export function DokumentListe({ docs, onOpen, onDelete, onReadAgain, reading, onStatus }) {
  const [filter, setFilter] = useState('alle');
  const [sort, setSort] = useState(() => remembered('docSort', SORTS));
  const [selected, setSelected] = useState(new Set());
  const [exporting, setExporting] = useState(false);

  const shown = arrange(docs, filter, sort);
  // Nur was sichtbar ist, zählt als ausgewählt. So wird nichts gelöscht, das der Filter gerade verbirgt.
  const picked = shown.filter((d) => selected.has(d.id));
  const all = shown.length > 0 && picked.length === shown.length;

  const pickSort = (e) => {
    setSort(e.target.value);
    try { localStorage.setItem('docSort', e.target.value); } catch {}
  };

  async function savePdf() {
    setExporting(true);
    onStatus('Erstelle PDF …');
    try {
      const blob = await api('/api/documents/export', { method: 'POST', body: JSON.stringify({ ids: picked.map((d) => d.id) }), blob: true });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `Befunde_${new Date().toLocaleDateString('sv-SE')}.pdf`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 60000);
      onStatus(`${picked.length === 1 ? '1 Befund' : `${picked.length} Befunde`} als PDF gespeichert.`);
    } catch (e) {
      const bad = picked.filter((d) => e.data?.failed?.includes(d.id)).map((d) => `${docTitle(d)} (${d.filename})`);
      onStatus(bad.length ? `Kein PDF erstellt. Diese Originale lassen sich nicht einfügen, bitte abwählen: ${bad.join(', ')}` : `Fehler: ${e.message}`);
    }
    setExporting(false);
  }

  if (!docs.length) return <p className="muted">Noch keine Dokumente</p>;
  return (
    <>
      <div className="doc-tools">
        <select aria-label="Dokumente filtern" value={filter} onChange={(e) => setFilter(e.target.value)}>
          {FILTERS.map(([id, label, keep]) => <option key={id} value={id}>{label} ({docs.filter(keep).length})</option>)}
        </select>
        <select aria-label="Dokumente sortieren" value={sort} onChange={pickSort}>
          {SORTS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select>
        {shown.length > 0 && (
          <label className="check">
            <input type="checkbox" checked={all} onChange={() => setSelected(new Set(all ? [] : shown.map((d) => d.id)))} />
            Alle auswählen
          </label>
        )}
      </div>

      {shown.length ? (
        <ul className="doc-list">
          {shown.map((d) => (
            <li key={d.id} className={`doc-card${selected.has(d.id) ? ' on' : ''}`}>
              <button className="doc-open" onClick={() => onOpen(d)}>
                <Vorschau doc={d} />
                <span className="doc-text">
                  <span className="doc-date">{fmtDate(d.doc_date)}</span>
                  <span className="doc-title">{docTitle(d)}</span>
                  <span className="muted small">{[d.first_parameter ? d.doc_type : d.filename, d.provider, `hochgeladen ${uploadDay(d.created_at)}`].filter(Boolean).join(' · ')}</span>
                  <Status doc={d} />
                </span>
              </button>
              <span className="doc-side">
                <label className="doc-pick"><input type="checkbox" aria-label={`${docName(d)} auswählen`} checked={selected.has(d.id)} onChange={() => setSelected(toggled(selected, d.id))} /></label>
                <button className="icon-btn" title="Befund löschen" aria-label={`${docName(d)} löschen`} onClick={() => onDelete([d])}><Trash2 size={16} /></button>
              </span>
              {d.status === 'review' && d.origin === 'ohne-ki' && !d.value_count && <ReadAgain doc={d} reading={reading} onReadAgain={onReadAgain} icon={<Sparkles size={15} />} label="Mit KI auslesen" />}
              {d.status === 'error' && <ReadAgain doc={d} reading={reading} onReadAgain={onReadAgain} icon={<RotateCw size={15} />} label="Nochmal einlesen" />}
            </li>
          ))}
        </ul>
      ) : <p className="muted">Keine Dokumente mit diesem Status</p>}

      {picked.length > 0 && (
        <div className="doc-bar">
          <button className="btn primary" onClick={savePdf} disabled={exporting}><FileDown size={15} /> Als PDF speichern ({picked.length})</button>
          <button className="btn danger" onClick={() => onDelete(picked)} disabled={exporting}><Trash2 size={15} /> Löschen ({picked.length})</button>
          <button className="btn" onClick={() => setSelected(new Set())} disabled={exporting}>Auswahl entfernen</button>
        </div>
      )}
    </>
  );
}

function ReadAgain({ doc, reading, onReadAgain, icon, label }) {
  const [estimate, setEstimate] = useState(null);
  const [pending, setPending] = useState(true);
  const [error, setError] = useState(false);
  useEffect(() => {
    let on = true;
    setPending(true);
    estimateStored(doc.id).then((data) => { if (on) { setEstimate(data); setPending(false); } }).catch(() => { if (on) { setError(true); setPending(false); } });
    return () => { on = false; };
  }, [doc.id]);
  return (
    <div className="doc-again-wrap">
      <button className="btn doc-again" onClick={() => onReadAgain(doc)} disabled={reading != null}>{icon} {label}</button>
      <KostenHinweis estimate={estimate} pending={pending} error={error} />
    </div>
  );
}

const REF = { ok: ['im Bereich', '●'], low: ['zu tief', '▼'], high: ['zu hoch', '▲'] };
const META = [['doc_date', 'Datum'], ['doc_type', 'Art'], ['provider', 'Praxis'], ['lab', 'Labor'], ['notes', 'Notizen']];
const COLUMNS = [['value', 'Wert'], ['unit', 'Einheit'], ['ref_low', 'Ref. von'], ['ref_high', 'Ref. bis'], ['measured_on', 'Datum']];

// ---- Ein Befund: Angaben, Ergebnisse und Original, zum Korrigieren umschaltbar ----
export function BefundDetail({ id, onChange, onClose }) {
  const ref = useRef(null);
  const [doc, setDoc] = useState(null);
  const [vals, setVals] = useState([]);
  const [tab, setTab] = useState('werte');
  const [edit, setEdit] = useState(false);
  const [meta, setMeta] = useState({}); // nur geänderte Felder
  const [drafts, setDrafts] = useState({}); // Wert-id -> geänderte Felder
  const [selected, setSelected] = useState(new Set());
  const [ask, setAsk] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');

  async function load() {
    const [d, v] = await Promise.all([api(`/api/documents/${id}`), api(`/api/documents/${id}/values`)]);
    setDoc(d);
    setVals(v);
    return d;
  }
  useEffect(() => {
    ref.current.showModal();
    load().then((d) => { if (d.status !== 'done') setTab('original'); }).catch((e) => setError(e.message));
  }, []);

  const dirty = Object.keys(meta).length > 0 || Object.keys(drafts).length > 0;
  const stopEdit = () => { setEdit(false); setMeta({}); setDrafts({}); setSelected(new Set()); setError(''); };
  const startEdit = () => { setEdit(true); setTab('werte'); setStatus(''); };
  function close() {
    if (busy) return;
    if (dirty) setError('Du hast ungespeicherte Änderungen. Bitte speichern oder abbrechen.');
    else onClose();
  }

  async function save() {
    setBusy(true);
    setError('');
    try {
      let n = 0;
      if (Object.keys(meta).length) n += (await patch(`/api/documents/${id}`, meta)).changed;
      for (const [vid, d] of Object.entries(drafts)) {
        try {
          n += (await patch(`/api/values/${vid}`, d)).changed;
        } catch (e) {
          throw new Error(`${vals.find((v) => v.id === Number(vid))?.parameter}: ${e.message}`);
        }
      }
      await load();
      stopEdit();
      setStatus(n ? 'Änderungen gespeichert.' : 'Nichts geändert.');
    } catch (e) {
      setError(e.message);
    }
    setBusy(false);
    onChange?.();
  }

  async function deleteVals(rows) {
    const r = await post('/api/values/delete', { ids: rows.map((v) => v.id) });
    const gone = new Set(rows.map((v) => v.id));
    // Nur die Zeilen entfernen, damit noch nicht gespeicherte Korrekturen erhalten bleiben
    setVals((prev) => prev.filter((v) => !gone.has(v.id)));
    setDrafts((prev) => Object.fromEntries(Object.entries(prev).filter(([vid]) => !gone.has(Number(vid)))));
    setSelected(new Set());
    setStatus(`${werte(r.deleted)} gelöscht.`);
    onChange?.();
  }

  const setField = (k) => (e) => setMeta({ ...meta, [k]: e.target.value });
  const cell = (row, field) => drafts[row.id]?.[field] ?? (field === 'value' ? shownValue(row) : row[field] ?? '');
  const setCell = (row, field, v) => setDrafts({ ...drafts, [row.id]: { ...drafts[row.id], [field]: v } });
  const picked = vals.filter((v) => selected.has(v.id));

  const metaInput = (k, label) => {
    const props = { className: 'input', value: meta[k] ?? doc[k] ?? '', onChange: setField(k) };
    return (
      <label key={k} className={`field ${k}`}>
        <span>{label}</span>
        {k === 'doc_type' && <select {...props}>{['Laborbefund', 'Attest', 'Arztbrief', 'Impfausweis', 'Sonstiges'].map((t) => <option key={t}>{t}</option>)}</select>}
        {k === 'notes' && <textarea rows={3} {...props} />}
        {k !== 'doc_type' && k !== 'notes' && <input type={k === 'doc_date' ? 'date' : 'text'} {...props} />}
        {k === 'doc_date' && <span>Werte mit dem bisherigen Datum ziehen mit.</span>}
      </label>
    );
  };

  return (
    <dialog ref={ref} className="dialog detail" aria-labelledby="befund-titel" onCancel={(e) => { if (e.target === ref.current) { e.preventDefault(); close(); } }}>
      {ask && (
        <LoeschDialog
          title={ask.length === 1 ? 'Diesen Wert löschen?' : `${ask.length} Werte löschen?`}
          items={ask.map((v) => ({ id: v.id, text: `${v.parameter}: ${shownValue(v) || '–'} ${v.unit || ''} (${fmtDate(v.measured_on)})` }))}
          note="Der Befund und der Scan bleiben erhalten. Das lässt sich nicht rückgängig machen, der alte Wert steht danach nur noch im Audit Trail."
          onConfirm={() => deleteVals(ask)}
          onClose={() => setAsk(null)}
        />
      )}
      <header className="review-head">
        <div>
          <h3 id="befund-titel">{doc?.status === 'error' ? 'Unbekanntes Dokument' : 'Ergebnisse'}</h3>
          <div className="muted small">{doc?.filename}</div>
        </div>
        <span className="detail-buttons">
          {doc?.status === 'done' && !edit && <button className="btn" onClick={startEdit}><Pencil size={15} /> Bearbeiten</button>}
          <button className="icon-btn plain" onClick={close} aria-label="Schliessen" title="Schliessen"><X size={20} /></button>
        </span>
      </header>

      <div className="detail-body">
        {!doc && !error && <p className="muted">Lade …</p>}
        {doc && (edit
          ? <div className="review-meta">{META.map(([k, label]) => metaInput(k, label))}</div>
          : doc.status === 'done' && (
            <dl className="detail-meta">
              {META.map(([k, label]) => <div key={k}><dt>{label}</dt><dd>{(k === 'doc_date' ? doc[k] && fmtDate(doc[k]) : doc[k]) || 'Nicht angegeben'}</dd></div>)}
            </dl>
          ))}

        {doc && (
          <div className="segment">
            <button aria-pressed={tab === 'werte'} onClick={() => setTab('werte')}>Ergebnisse</button>
            <button aria-pressed={tab === 'original'} onClick={() => setTab('original')}>Dokument</button>
          </div>
        )}

        {doc && tab === 'original' && <div className="review-original"><Original id={id} mime={doc.mime} page={doc.page} /></div>}
        {doc && tab === 'werte' && (
          <>
            {!vals.length && <p className="muted">{doc.status === 'done' ? 'Keine Werte in diesem Dokument' : 'Hier wurde noch nichts erkannt. In der Liste kannst du den Befund nochmal einlesen.'}</p>}
            <ul className="results">
              {vals.map((v) => {
                const st = refStatus(v);
                return edit ? (
                  <li key={v.id} className="result-edit">
                    <label className="result-name"><input type="checkbox" aria-label={`${v.parameter} auswählen`} checked={selected.has(v.id)} onChange={() => setSelected(toggled(selected, v.id))} /> {v.parameter}</label>
                    <button className="icon-btn" title="Wert löschen" aria-label={`${v.parameter} löschen`} onClick={() => setAsk([v])}><Trash2 size={16} /></button>
                    <div className="result-fields">
                      {COLUMNS.map(([f, label]) => (
                        <label key={f} className={`f-${f}`}><span className="small muted">{label}</span>
                          <input className="input" type={f === 'measured_on' ? 'date' : 'text'} aria-label={`${label}, ${v.parameter}`} value={cell(v, f)} onChange={(e) => setCell(v, f, e.target.value)} />
                        </label>
                      ))}
                    </div>
                  </li>
                ) : (
                  <li key={v.id}>
                    <span className="result-name">{v.parameter}
                      <span className="muted small">{[refText(v), v.measured_on !== doc.doc_date && fmtDate(v.measured_on)].filter(Boolean).join(' · ')}</span>
                    </span>
                    <span className="result-value">{shownValue(v)} {v.unit}
                      {st && <span className={`result-state small ${st}`}>{REF[st][0]} <span aria-hidden="true">{REF[st][1]}</span></span>}
                    </span>
                  </li>
                );
              })}
            </ul>
            {doc.findings.length > 0 && <><h4>Auffälligkeiten aus dem Text</h4><ul className="detail-findings">{doc.findings.map((f, i) => <li key={i}>{f}</li>)}</ul></>}
          </>
        )}
      </div>

      <footer className="review-foot">
        {error && <div className="alert" role="alert">{error}</div>}
        <div className="small muted" role="status">{status}</div>
        {edit && (
          <div className="row">
            <button className="btn danger" disabled={!picked.length || busy} onClick={() => setAsk(picked)}><Trash2 size={15} /> Werte löschen ({picked.length})</button>
            <span className="grow" />
            <button className="btn" onClick={stopEdit} disabled={busy}>Abbrechen</button>
            <button className="btn primary" onClick={save} disabled={busy || !dirty}>Speichern</button>
          </div>
        )}
      </footer>
    </dialog>
  );
}
