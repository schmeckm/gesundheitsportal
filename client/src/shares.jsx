import React, { useEffect, useRef, useState } from 'react';
import { Copy, Share2, X } from 'lucide-react';
import { api, post } from './api.js';
import './accounts.css';

// Reihenfolge und Namen wie auf der Druckseite
export const SECTIONS = [
  ['historie', 'Krankheitshistorie'], ['medikamente', 'Medikamente'], ['auffaellig', 'Auffälligkeiten'], ['labor', 'Laborwerte im Verlauf'], ['schilddruese', 'Jostel-TSH-Index'],
  ['zeitachse', 'Zeitachse'], ['fragen', 'Offene Fragen'], ['checkin', 'Stimmung, Energie und Schlaf'],
];
const DAYS = [[1, '1 Tag'], [7, '7 Tage'], [14, '14 Tage'], [30, '30 Tage']];
const time = (ms) => new Date(ms).toLocaleString('de-CH', { dateStyle: 'medium', timeStyle: 'short' });
const local = ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname);

// ---- Zusammenfassung freigeben: Link nur zum Lesen, befristet und widerrufbar ----
export function Freigaben({ onClose }) {
  const ref = useRef(null);
  const [list, setList] = useState([]);
  const [f, setF] = useState({ label: '', days: 7, sections: ['historie', 'medikamente', 'auffaellig', 'labor'] });
  const [link, setLink] = useState('');
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { ref.current.showModal(); api('/api/shares').then(setList).catch((e) => setError(e.message)); }, []);

  async function run(call, done) {
    setBusy(true);
    setError('');
    setStatus('');
    try {
      const r = await call;
      setList(r.shares);
      done(r);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  const create = (e) => {
    e.preventDefault();
    run(post('/api/shares', f), (r) => { setLink(`${window.location.origin}/freigabe#${r.token}`); setF({ ...f, label: '' }); });
  };
  const revoke = (s) => run(post(`/api/shares/${s.id}/revoke`, {}), () => { setLink(''); setStatus(`Freigabe für ${s.label} widerrufen.`); });
  const toggle = (id) => setF({ ...f, sections: f.sections.includes(id) ? f.sections.filter((s) => s !== id) : [...f.sections, id] });
  async function copy() {
    try { await navigator.clipboard.writeText(link); setStatus('Link kopiert.'); } catch { setStatus('Kopieren ging nicht. Bitte den Link von Hand markieren.'); }
  }

  const active = list.filter((s) => s.active);
  const ended = list.filter((s) => !s.active);
  const used = (s) => (s.uses ? `${s.uses}-mal geöffnet, zuletzt ${time(s.last_used_at)}` : 'noch nie geöffnet');

  return (
    <dialog ref={ref} className="dialog accounts" aria-labelledby="freigabe-titel" onClose={onClose}>
      <div className="accounts-head">
        <h3 id="freigabe-titel"><Share2 size={17} /> Zusammenfassung freigeben</h3>
        <button className="icon-btn" aria-label="Schliessen" onClick={() => ref.current.close()}><X size={18} /></button>
      </div>
      <p className="small muted">Du bekommst einen Link für deine Ärztin oder deinen Arzt. Er zeigt immer den aktuellen Stand der gewählten Abschnitte, nur zum Lesen. Wer den Link hat, kann ihn öffnen, also gib ihn nur gezielt weiter.</p>
      {local && <p className="small">Das Portal läuft gerade nur auf diesem Rechner, der Link öffnet sich deshalb auch nur hier. Für die Praxis nimm vorerst den Ausdruck oder das PDF.</p>}
      {error && <div className="alert" role="alert">{error}</div>}
      <div role="status">
        {status && <p className="small">{status}</p>}
        {link && (
          <div className="accounts-new">
            <p>Der Link wird nur jetzt angezeigt:</p>
            <code className="share-link">{link}</code>
            <button className="btn" onClick={copy}><Copy size={15} /> Link kopieren</button>
          </div>
        )}
      </div>

      {active.length > 0 && (
        <ul className="accounts-list" aria-label="Aktive Freigaben">
          {active.map((s) => (
            <li key={s.id}>
              <div className="accounts-row">
                <span><b>{s.label}</b><br /><span className="muted small">bis {time(s.expires_at)} · {used(s)}<br />{SECTIONS.filter(([id]) => s.sections.includes(id)).map(([, n]) => n).join(', ')}</span></span>
                <button className="btn danger" disabled={busy} onClick={() => revoke(s)} aria-label={`Freigabe für ${s.label} widerrufen`}>Widerrufen</button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <form className="share-form" onSubmit={create}>
        <label className="field"><span>Für wen</span>
          <input className="input" required maxLength={80} placeholder="zum Beispiel Praxis Muster" value={f.label} onChange={(e) => setF({ ...f, label: e.target.value })} /></label>
        <label className="field"><span>Gültig</span>
          <select className="input" value={f.days} onChange={(e) => setF({ ...f, days: Number(e.target.value) })}>{DAYS.map(([d, t]) => <option key={d} value={d}>{t}</option>)}</select></label>
        <fieldset>
          <legend>Was darf man sehen?</legend>
          {SECTIONS.map(([id, name]) => <label key={id}><input type="checkbox" checked={f.sections.includes(id)} onChange={() => toggle(id)} /> {name}</label>)}
          <p className="small muted">Stimmung, Energie und Schlaf erscheinen unter Auffälligkeiten und in der Zeitachse.</p>
        </fieldset>
        <button className="btn primary" disabled={busy || !f.label.trim() || !f.sections.length}><Share2 size={15} /> Link erstellen</button>
      </form>

      {ended.length > 0 && (
        <details>
          <summary className="small">Beendet ({ended.length})</summary>
          <ul className="small muted">{ended.map((s) => <li key={s.id}>{s.label}: {s.revoked_at ? `widerrufen am ${time(s.revoked_at)}` : `abgelaufen am ${time(s.expires_at)}`}, {used(s)}</li>)}</ul>
        </details>
      )}
    </dialog>
  );
}
