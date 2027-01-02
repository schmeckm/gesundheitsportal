import React, { useEffect, useRef, useState } from 'react';
import { Mail, X, Search, ClipboardCheck, ExternalLink, Unplug, Eye } from 'lucide-react';
import { api, post, put, fmtDate } from './api.js';
import { werte } from './cards-b.jsx';
import { UNREAD } from './review.jsx';
import { estimateFiles, mimeFromName } from './read-estimate.js';
import { KostenHinweis, useEstimate } from './read-cost.jsx';
import { PdfPreview } from './pdf-preview.jsx';
import { mailProvider } from './mail-provider.js';
import { ImapWizard } from './mail-imap.jsx';
import './review.css';
import './gmail.css';

// Rückkehr von der Google-Anmeldung: Code einmal lesen und sofort aus der Adresse entfernen
function takeReturn() {
  if (window.location.pathname !== '/gmail') return null;
  const q = new URLSearchParams(window.location.search);
  window.history.replaceState(null, '', '/');
  return { code: q.get('code'), state: q.get('state'), error: q.get('error') };
}
let returned = takeReturn();
// Welches Fenster vor der Anmeldung offen war: 'import', 'send' oder null
export const cameFromGoogle = returned && (returned.state?.startsWith('send.') ? 'send' : 'import');

export async function finishGoogle() {
  const back = returned;
  returned = null;
  if (back?.error) throw new Error(back.error === 'access_denied' ? 'Du hast die Anmeldung bei Google abgebrochen.' : `Google meldet: ${back.error}`);
  if (back?.code) await post('/api/gmail/connect', { code: back.code, state: back.state });
}
export const startGoogle = async (send) => { window.location.assign((await post('/api/gmail/login', { send })).url); };
export const GETRENNT = 'Im Portal getrennt. Google hat den Widerruf nicht bestätigt, bitte entferne den Zugriff auch in deinem Google-Konto unter «Verbindungen zu Drittanbietern».';

const mb = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1).replace('.', ',')} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`);
const keyOf = (f) => `${f.message_id}/${f.part_id}`;
const befunde = (n) => (n === 1 ? '1 Befund' : `${n} Befunde`);

export function GmailImport({ onDone, onReview, onClose }) {
  const ref = useRef(null);
  const [acc, setAcc] = useState(null);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [addr, setAddr] = useState('');
  const prov = mailProvider(addr);
  const [locked, setLocked] = useState(false); // während des Imports nicht schliessen

  const load = () => api('/api/gmail').then(setAcc);

  useEffect(() => {
    ref.current.showModal();
    (async () => {
      try {
        await finishGoogle();
      } catch (e) {
        setError(e.message);
      }
      load().catch((e) => setError(e.message));
    })();
  }, []);

  useEffect(() => {
    if (!locked) return undefined;
    const warn = (e) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [locked]);

  async function run(fn) {
    setError('');
    setNote('');
    try {
      await fn();
    } catch (e) {
      setError(e.message);
      load().catch(() => {}); // Verbindung kann inzwischen abgelaufen sein
    }
  }

  const connect = () => run(() => startGoogle(false));
  const disconnect = () => run(async () => {
    const r = await post('/api/gmail/disconnect', {});
    setNote(r.revoked ? 'Verbindung getrennt.' : GETRENNT);
    await load();
  });
  const forget = () => run(async () => { await api('/api/gmail/client', { method: 'DELETE' }); await load(); });

  return (
    <dialog ref={ref} className="dialog gmail" aria-labelledby="gmail-titel" onCancel={(e) => { if (e.target !== ref.current) return; e.preventDefault(); if (!locked) onClose(); }}>
      <header className="gmail-head">
        <h3 id="gmail-titel"><Mail size={18} /> {acc?.configured && !acc.connected && prov?.route === 'imap' ? 'Befunde aus dem Postfach' : 'Befunde aus Gmail'}</h3>
        <button className="icon-btn plain" onClick={onClose} disabled={locked} aria-label="Schliessen"><X size={20} /></button>
      </header>
      {error && <div className="alert" role="alert">{error}</div>}
      {note && <p className="small" role="status">{note}</p>}
      {!acc && !error && <p className="muted">Lade …</p>}
      {acc && !acc.configured && <Setup onSave={(v) => run(async () => { await put('/api/gmail/client', v); await load(); })} />}
      {acc?.configured && !acc.connected && (
        <>
          {acc.expired && <p>Die Anmeldung bei Google gilt nicht mehr. Verbinde dein Konto neu.</p>}
          <label className="field"><span>Deine Mailadresse, nur zur Erkennung. Sie wird nicht gespeichert.</span>
            <input className="input" type="email" autoComplete="email" value={addr} onChange={(e) => setAddr(e.target.value)} /></label>
          {prov && (prov.route === 'gmail' && <p className="small" role="status">Das ist ein Gmail-Konto. Du kannst es hier verbinden.</p>)}
          {prov && !prov.route && <p className="small" role="status">{prov.name ? `${prov.name} ist hier noch nicht angebunden.` : 'Dieser Anbieter ist hier noch nicht angebunden.'} Du kannst Befunde als PDF oder Bild hochladen.</p>}
        </>
      )}
      {acc?.configured && !acc.connected && prov?.route === 'imap' && (
        <ImapWizard addr={addr} prov={prov} onDone={onDone} onReview={onReview} />
      )}
      {acc?.configured && !acc.connected && (!prov || prov.route === 'gmail') && (
        <>
          <ol className="gmail-points gmail-steps">
            <li><b>Verbinden.</b> Das Portal bekommt dafür nur Lesezugriff. Google erteilt ihn für das ganze Postfach, enger geht es dort nicht.</li>
            <li><b>Auswählen.</b> Gesucht wird nach Mails mit PDF- oder Bildanhang zu Labor, Arztbrief, Spital, Radiologie und ähnlichen Berichten. Wahrscheinliche Befunde stehen oben. Den Mailtext ruft das Portal nicht ab.</li>
            <li><b>Prüfen und importieren.</b> Mit «Ansehen» öffnest du einen Anhang, ohne ihn zu speichern. Importiert wird nur, was du ankreuzt. Danach prüfst du die Werte wie beim Hochladen.</li>
          </ol>
          <div className="row">
            <button className="btn primary" onClick={connect}>Mit Google verbinden</button>
            {!acc.send && <button className="btn" onClick={forget}>Zugangsdaten löschen</button>}
          </div>
        </>
      )}
      {acc?.connected && (
        <>
          <div className="gmail-account small">
            <span>Verbunden{acc.email ? ` mit ${acc.email}` : ''}, {acc.send ? 'Lesen und Senden' : 'nur Lesezugriff'}</span>
            <button className="btn" onClick={disconnect} disabled={locked}><Unplug size={15} /> Trennen</button>
          </div>
          <Treffer run={run} locked={locked} setLocked={setLocked} onDone={onDone} onReview={onReview} />
        </>
      )}
    </dialog>
  );
}

// ---- Einmalige Einrichtung ----
export function Setup({ onSave }) {
  const [f, setF] = useState({ client_id: '', client_secret: '' });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const link = (href, text) => <a className="link" href={href} target="_blank" rel="noreferrer">{text} <ExternalLink size={13} /></a>;
  return (
    <form onSubmit={(e) => { e.preventDefault(); onSave(f); }}>
      <p>Einmalig brauchst du einen eigenen Zugang bei Google. Er gilt nur für dein eigenes Konto.</p>
      <ol className="gmail-steps">
        <li>{link('https://console.cloud.google.com/auth/overview/personal?clientType=web', 'Persönlichen Modus bei Google öffnen')} und mit dem Konto anmelden, das du für deine Befunde und E-Mails nutzt.</li>
        <li>Anwendungstyp «Webanwendung» wählen, den Haken für KI-Agenten entfernen und als autorisierte Weiterleitungs-URI genau das eintragen: <code>{window.location.origin}/gmail</code></li>
        <li>Client-ID und Clientschlüssel hier einfügen. Google zeigt den Schlüssel nur dieses eine Mal.</li>
        <li>Im selben Projekt die {link('https://console.cloud.google.com/apis/library/gmail.googleapis.com', 'Gmail-API aktivieren')}.</li>
      </ol>
      <label className="field"><span>Client-ID</span><input className="input" required autoComplete="off" spellCheck={false} value={f.client_id} onChange={set('client_id')} /></label>
      <label className="field"><span>Clientschlüssel</span><input className="input" type="password" required autoComplete="off" value={f.client_secret} onChange={set('client_secret')} /></label>
      <p className="small muted">Beides wird verschlüsselt im Portal gespeichert.</p>
      <button className="btn primary">Speichern</button>
    </form>
  );
}

// ---- Trefferliste mit Auswahl ----
function Treffer({ run, locked, setLocked, onDone, onReview }) {
  const [term, setTerm] = useState('');
  const [list, setList] = useState(null); // { files, next, term }
  const [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState(new Set());
  const [state, setState] = useState({}); // je Anhang: { kind, text }
  const [first, setFirst] = useState(null); // erster importierter Befund
  const [count, setCount] = useState(0);
  const [preview, setPreview] = useState(null); // { key, filename, mime, url, blob }
  const [looking, setLooking] = useState(null);
  const previewUrl = useRef(null);

  useEffect(() => () => { if (previewUrl.current) URL.revokeObjectURL(previewUrl.current); }, []);
  useEffect(() => {
    const dialog = document.getElementById('gmail-titel')?.closest('dialog');
    dialog?.classList.toggle('looking', !!preview);
    return () => dialog?.classList.remove('looking');
  }, [preview]);

  const hidePreview = () => {
    if (previewUrl.current) URL.revokeObjectURL(previewUrl.current);
    previewUrl.current = null;
    setPreview(null);
  };

  const show = (f) => run(async () => {
    setLooking(keyOf(f));
    try {
      const blob = await api('/api/gmail/preview', { method: 'POST', body: JSON.stringify({ message_id: f.message_id, part_id: f.part_id }), blob: true });
      if (previewUrl.current) URL.revokeObjectURL(previewUrl.current);
      const url = URL.createObjectURL(blob);
      previewUrl.current = url;
      setPreview({ key: keyOf(f), filename: f.filename, mime: mimeFromName(f.filename, blob.type), url, blob });
    } finally {
      setLooking(null);
    }
  });

  const search = (page) => run(async () => {
    setBusy(true);
    try {
      const used = page ? list.term : term.trim();
      const r = await post('/api/gmail/search', { term: used, page });
      setList({ files: page ? [...list.files, ...r.files] : r.files, next: r.next, term: used });
      if (!page) { setPicked(new Set()); setState({}); hidePreview(); }
    } finally {
      setBusy(false);
    }
  });
  useEffect(() => { search(); }, []);

  const free = (f) => !f.imported && !['done', 'dup'].includes(state[keyOf(f)]?.kind);
  const chosen = list ? list.files.filter((f) => free(f) && picked.has(keyOf(f))) : [];
  const toggle = (k) => setPicked((prev) => { const next = new Set(prev); next.has(k) ? next.delete(k) : next.add(k); return next; });
  const estimateKey = chosen.map((f) => `${keyOf(f)}:${f.size}`).join('|');
  const { estimate, pending, error } = useEstimate(
    () => estimateFiles(chosen.map((f) => ({ mime: mimeFromName(f.filename), size: f.size, filename: f.filename }))),
    estimateKey,
  );

  async function start() {
    setLocked(true);
    const set = (f, kind, text) => setState((s) => ({ ...s, [keyOf(f)]: { kind, text } }));
    chosen.forEach((f) => set(f, 'wait', 'wartet'));
    // Nacheinander, damit ein Fehler nur diese eine Datei trifft
    for (const f of chosen) {
      set(f, 'busy', 'wird gelesen …');
      try {
        const r = await post('/api/gmail/import', { message_id: f.message_id, part_id: f.part_id });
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
    setLocked(false);
  }

  const off = busy || locked;
  return (
    <>
      <form className="row" onSubmit={(e) => { e.preventDefault(); search(); }}>
        <input className="input grow" aria-label="Eigener Suchbegriff" placeholder="Eigener Suchbegriff, z. B. Name des Labors" value={term} disabled={off} onChange={(e) => setTerm(e.target.value)} />
        <button className="btn" disabled={off}><Search size={15} /> Suchen</button>
      </form>
      {busy && !list && <p className="muted" role="status">Suche nach Befunden …</p>}
      {list && !list.files.length && <p className="muted">{list.next ? 'In den neuesten Mails nichts Passendes gefunden.' : 'Keine passenden Anhänge gefunden.'} Versuche es mit dem Namen des Labors oder der Praxis.</p>}
      {list?.files.length > 0 && (
        <ul className="gmail-list">
          {list.files.map((f) => {
            const k = keyOf(f);
            const s = state[k];
            return (
              <li key={k}>
                <label className={free(f) ? '' : 'off'}>
                  <input type="checkbox" checked={picked.has(k) && free(f)} disabled={off || !free(f)} onChange={() => toggle(k)} />
                  <span className="gmail-file">
                    <b>{f.filename}</b>
                    <span className="small">{fmtDate(f.date)} · {f.from} · {mb(f.size)}</span>
                    {f.subject && <span className="small muted">{f.subject}</span>}
                    {s ? <span className={`small gmail-state ${s.kind}`}>{s.text}</span>
                      : f.imported ? <span className="small gmail-state done">Schon importiert</span>
                      : !f.likely && <span className="small gmail-state dup">Unsicher, ob es ein Befund ist</span>}
                  </span>
                </label>
                <button type="button" className="btn gmail-see" onClick={() => show(f)} disabled={off || looking != null} aria-label={`${f.filename} ansehen`}>
                  <Eye size={15} /> {looking === k ? 'Lädt …' : 'Ansehen'}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {list?.next && <button className="btn" onClick={() => search(list.next)} disabled={off}>{busy ? 'Suche …' : 'Ältere Mails durchsuchen'}</button>}
      {preview && (
        <div className="gmail-preview">
          <div className="gmail-preview-head">
            <b>{preview.filename}</b>
            <a className="btn" href={preview.url} target="_blank" rel="noreferrer"><ExternalLink size={15} /> In neuem Tab</a>
            <button type="button" className="btn" onClick={hidePreview}>Schliessen</button>
          </div>
          {preview.mime === 'application/pdf'
            ? <PdfPreview blob={preview.blob} title={`Vorschau von ${preview.filename}`} />
            : <img src={preview.url} alt={`Vorschau von ${preview.filename}`} />}
        </div>
      )}
      {list?.files.length > 0 && (
        <footer className="gmail-foot">
          <p className="small muted">Ansehen holt die Datei nur zum Lesen. Zum Auslesen geht jede angekreuzte Datei an die Anthropic-API.</p>
          {chosen.length > 0 && <KostenHinweis estimate={estimate} pending={pending} error={error} many={chosen.length > 1 ? `${chosen.length} Befunde` : ''} />}
          <div className="row">
            {count > 0 && !locked && <button className={`btn${chosen.length ? '' : ' primary'}`} onClick={() => onReview(first)}><ClipboardCheck size={15} /> {befunde(count)} prüfen</button>}
            {(chosen.length > 0 || locked || !count) && <button className="btn primary" onClick={start} disabled={off || !chosen.length}>{locked ? 'Importiere …' : chosen.length ? `${befunde(chosen.length)} importieren` : 'Befunde ankreuzen'}</button>}
          </div>
          <div className="sr-only" role="status">{locked ? 'Import läuft' : count ? `${befunde(count)} importiert` : ''}</div>
        </footer>
      )}
    </>
  );
}
