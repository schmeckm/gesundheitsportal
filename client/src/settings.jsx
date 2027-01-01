import React, { useEffect, useRef, useState } from 'react';
import { Settings, X } from 'lucide-react';
import { api, fmtDate, put } from './api.js';
import { Formel } from './formula.jsx';
import './accounts.css';
import './settings.css';

const usd = (n) => `USD ${n.toLocaleString('de-CH', { minimumFractionDigits: 2, maximumFractionDigits: 3 })}`;

// ---- Einstellungen des Portals (nur die Person, die es eingerichtet hat) ----
export function Einstellungen({ onClose }) {
  const ref = useRef(null);
  useEffect(() => { ref.current.showModal(); }, []);
  return (
    <dialog ref={ref} className="dialog accounts" aria-labelledby="einstellungen-titel" onClose={onClose}>
      <div className="accounts-head">
        <h3 id="einstellungen-titel"><Settings size={17} /> Einstellungen</h3>
        <button className="icon-btn" aria-label="Schliessen" onClick={() => ref.current.close()}><X size={18} /></button>
      </div>
      <KiModell />
    </dialog>
  );
}

function KiModell() {
  const [data, setData] = useState(null);
  const [value, setValue] = useState('');
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const show = (d) => { setData(d); setValue(d.current); };
  useEffect(() => { api('/api/ai-costs/model').then(show).catch((e) => setError(e.message)); }, []);

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setStatus('');
    try {
      const d = await put('/api/ai-costs/model', { model: value });
      show(d);
      setStatus(`Gespeichert. Ab jetzt gilt ${d.models.find((m) => m.id === d.current).name}.`);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="model-form" onSubmit={save}>
      {error && <div className="alert" role="alert">{error}</div>}
      {data && (
        <>
          <fieldset disabled={busy}>
            <legend>KI-Modell</legend>
            <p className="muted small">Gilt für alle Konten: Befunde auslesen, Dr. Assistant, Erklärungen und Empfehlungen.</p>
            {data.models.map((m) => (
              <label key={m.id}>
                <input type="radio" name="modell" value={m.id} checked={value === m.id} onChange={() => { setValue(m.id); setStatus(''); }} />
                <span>
                  <b>{m.name}</b>{m.id === data.current && <span className="muted small"> · aktiv</span>}
                  <span className="line small">{m.text}</span>
                  <span className="line muted small">{m.example == null ? 'Preis unbekannt' : `${usd(m.example)} je Beispiel-Aufruf`}</span>
                  {m.keeps && <span className="line muted small">Anthropic bewahrt Anfragen und Antworten 30 Tage auf.</span>}
                </span>
              </label>
            ))}
          </fieldset>
          <div className="row"><button className="btn primary" disabled={busy || value === data.current}>Speichern</button></div>
          <p className="small" role="status">{status}</p>
          <p className="small muted">Beispiel-Aufruf: 10’000 Tokens Eingabe und 2’000 Ausgabe, der echte Verbrauch weicht ab. Preise vom {fmtDate(data.prices_as_of)}, ohne Steuern. <Formel id="ki-kosten" /></p>
        </>
      )}
    </form>
  );
}
