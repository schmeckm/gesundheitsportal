// Postfach über IMAP (GMX, web.de, Bluewin). Das App-Passwort bleibt nur im Speicher dieses Fensters und wird bei jedem Aufruf mitgeschickt.
import React, { useState } from 'react';
import { Search, ClipboardCheck, Eye } from 'lucide-react';
import { api, post, fmtDate } from './api.js';
import { PdfPreview } from './pdf-preview.jsx';
import { mimeFromName } from './read-estimate.js';
import { werte } from './cards-b.jsx';
import { UNREAD } from './review.jsx';

const mb = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1).replace('.', ',')} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`);
const keyOf = (f) => `${f.uid}/${f.part}`;
const befunde = (n) => (n === 1 ? '1 Befund' : `${n} Befunde`);

// Eigene Symbole: ein Kreis mit Kürzel und neutraler Farbe. Keine Markenlogos der Anbieter.
const SYMBOL = {
  gmx: { letters: 'GX', tone: 'indigo' },
  webde: { letters: 'wd', tone: 'good' },
  bluewin: { letters: 'BW', tone: 'muted' },
};
export function ProviderSymbol({ prov }) {
  const s = SYMBOL[prov.key] || { letters: '?', tone: 'muted' };
  return (
    <svg className="provider-symbol" width="28" height="28" viewBox="0 0 28 28" role="img" aria-label={`Symbol ${prov.name}`}>
      <circle cx="14" cy="14" r="13" className={`symbol-${s.tone}`} />
      <text x="14" y="18" textAnchor="middle" className="symbol-text">{s.letters}</text>
    </svg>
  );
}

export function ImapWizard({ addr, prov, onDone, onReview }) {
  const [step, setStep] = useState(1); // 1 = Anleitung und Passwort, 2 = Befunde wählen
  const [password, setPassword] = useState('');
  const [term, setTerm] = useState('');
  const [files, setFiles] = useState([]);
  const [picked, setPicked] = useState(new Set());
  const [state, setState] = useState({}); // je Anhang: { kind, text }
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [first, setFirst] = useState(null);
  const [count, setCount] = useState(0);
  const [preview, setPreview] = useState(null); // { key, filename, mime, url, blob }
  const [looking, setLooking] = useState(null);

  const body = (extra) => ({ provider: prov.key, email: addr.trim(), password, ...extra });

  async function search() {
    setBusy(true);
    setError('');
    try {
      const r = await post('/api/mail/imap/search', body({ term: term.trim() }));
      setFiles(r.files);
      setPicked(new Set());
      setState({});
      setStep(2);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function show(f) {
    const k = keyOf(f);
    setLooking(k);
    setError('');
    try {
      const blob = await api('/api/mail/imap/preview', { method: 'POST', body: JSON.stringify(body({ uid: f.uid, part: f.part })), blob: true });
      if (preview?.url) URL.revokeObjectURL(preview.url);
      const url = URL.createObjectURL(blob);
      setPreview({ key: k, filename: f.filename, mime: mimeFromName(f.filename, blob.type), url, blob });
    } catch (e) {
      setError(e.message);
    } finally {
      setLooking(null);
    }
  }

  function hidePreview() {
    if (preview?.url) URL.revokeObjectURL(preview.url);
    setPreview(null);
  }

  const free = (f) => !['done', 'dup'].includes(state[keyOf(f)]?.kind);
  const toggle = (k) => setPicked((prev) => { const next = new Set(prev); next.has(k) ? next.delete(k) : next.add(k); return next; });
  const chosen = files.filter((f) => free(f) && picked.has(keyOf(f)));

  async function start() {
    setBusy(true);
    const set = (f, kind, text) => setState((s) => ({ ...s, [keyOf(f)]: { kind, text } }));
    // Nacheinander, damit ein Fehler nur diese eine Datei trifft
    for (const f of chosen) {
      set(f, 'busy', 'wird gelesen …');
      try {
        const r = await post('/api/mail/imap/import', body({ uid: f.uid, part: f.part }));
        set(f, 'done', r.unread ? UNREAD : `${werte(r.values)} erkannt, bitte prüfen`);
        setFirst((id) => id ?? r.id);
        setCount((n) => n + 1);
      } catch (e) {
        if (e.data?.duplicate) set(f, 'dup', 'Schon im Portal, nicht nochmal gelesen');
        else set(f, 'error', `Fehler: ${e.message}`);
        if (e.status === 401) break;
      }
      onDone();
    }
    setPicked(new Set());
    setBusy(false);
  }

  if (step === 1) {
    return (
      <section className="imap-wizard" aria-label={`Anmeldung bei ${prov.name}`}>
        <p className="imap-badge"><ProviderSymbol prov={prov} /> <span>{prov.name}-Postfach</span></p>
        <ol className="gmail-points">
          <li>Im Postfach unter den Einstellungen IMAP einschalten. Der Weg dorthin steht in der Hilfe von {prov.name}.</li>
          <li>Dort ein App-Passwort erstellen und hier eintragen. Dein normales Passwort brauchst du nicht.</li>
          <li>Das Portal liest nur Anhänge, verändert oder löscht nichts. Das App-Passwort wird nicht gespeichert, du gibst es bei jedem Abruf neu ein.</li>
        </ol>
        <form className="row" onSubmit={(e) => { e.preventDefault(); if (password && !busy) search(); }}>
          <label className="field grow"><span>App-Passwort</span>
            <input className="input" type="password" autoComplete="off" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
          <label className="field grow"><span>Eigener Suchbegriff, optional</span>
            <input className="input" value={term} onChange={(e) => setTerm(e.target.value)} placeholder="z. B. Name des Labors" /></label>
          <button className="btn primary" disabled={!password || busy}><Search size={15} /> {busy ? 'Suche …' : 'Postfach durchsuchen'}</button>
        </form>
        {error && <p role="alert" className="small">{error}</p>}
      </section>
    );
  }

  return (
    <section className="imap-wizard" aria-label={`Befunde aus ${prov.name}`}>
      {!files.length && <p className="muted">In den letzten Mails nichts Passendes gefunden. Versuche es mit dem Namen des Labors oder der Praxis.</p>}
      {files.length > 0 && (
        <ul className="gmail-list">
          {files.map((f) => {
            const k = keyOf(f);
            const s = state[k];
            return (
              <li key={k}>
                <label className={free(f) ? '' : 'off'}>
                  <input type="checkbox" checked={picked.has(k) && free(f)} disabled={busy || !free(f)} onChange={() => toggle(k)} />
                  <span className="gmail-file">
                    <b>{f.filename}</b>
                    <span className="small">{fmtDate(f.date)} · {f.from} · {mb(f.size)}</span>
                    {f.subject && <span className="small muted">{f.subject}</span>}
                    {s ? <span className={`small gmail-state ${s.kind}`}>{s.text}</span>
                      : !f.likely && <span className="small gmail-state dup">Unsicher, ob es ein Befund ist</span>}
                  </span>
                </label>
                <button type="button" className="btn gmail-see" onClick={() => show(f)} disabled={busy || looking != null} aria-label={`${f.filename} ansehen`}>
                  <Eye size={15} /> {looking === k ? 'Lädt …' : 'Ansehen'}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {preview && (
        <div className="gmail-preview">
          <div className="gmail-preview-head">
            <b>{preview.filename}</b>
            <button type="button" className="btn" onClick={hidePreview}>Schliessen</button>
          </div>
          {preview.mime === 'application/pdf'
            ? <PdfPreview blob={preview.blob} title={`Vorschau von ${preview.filename}`} />
            : <img src={preview.url} alt={`Vorschau von ${preview.filename}`} />}
        </div>
      )}
      <footer className="gmail-foot">
        <p className="small muted">Zum Auslesen geht jede angekreuzte Datei an die Anthropic-API.</p>
        <div className="row">
          <button type="button" className="btn" onClick={() => { setPassword(''); setStep(1); }} disabled={busy}>Anderes Postfach</button>
          {count > 0 && !busy && <button className="btn" onClick={() => onReview(first)}><ClipboardCheck size={15} /> {befunde(count)} prüfen</button>}
          <button className="btn primary" onClick={start} disabled={busy || !chosen.length}>{busy ? 'Importiere …' : chosen.length ? `${befunde(chosen.length)} importieren` : 'Befunde ankreuzen'}</button>
        </div>
      </footer>
    </section>
  );
}
