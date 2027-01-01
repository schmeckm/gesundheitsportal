import React, { useEffect, useRef, useState } from 'react';
import { Settings, X } from 'lucide-react';
import { api, fmtDate, put } from './api.js';
import { Formel } from './formula.jsx';
import { Betreiber } from './privacy.jsx';
import './accounts.css';
import './settings.css';

const usd = (n) => `USD ${n.toLocaleString('de-CH', { minimumFractionDigits: 2, maximumFractionDigits: 3 })}`;

// ---- Einstellungen des Portals (nur Admins) ----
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
      <ChatAnbieter />
      <Betreiber />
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
            <p className="muted small">Claude von Anthropic, für alle Konten: Befunde auslesen, Erklärungen, Empfehlungen und, wenn unten nichts anderes gewählt ist, der Dr. Assistant.</p>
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

// ---- Anbieter für den Dr. Assistant. Vor einem Wechsel nach aussen muss die Weitergabe bestätigt werden. ----
function ChatAnbieter() {
  const [data, setData] = useState(null);
  const [provider, setProvider] = useState('');
  const [model, setModel] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const show = (d) => { setData(d); setProvider(d.provider); setModel(d.model || ''); setAgreed(false); };
  useEffect(() => { api('/api/ai-costs/assistant').then(show).catch((e) => setError(e.message)); }, []);

  function pick(p) {
    setProvider(p.id);
    setModel(p.id === data.provider ? data.model || '' : (p.models?.find((m) => m.standard) || p.models?.[0])?.id || '');
    setAgreed(false);
    setStatus('');
  }
  async function save(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setStatus('');
    try {
      const d = await put('/api/ai-costs/assistant', { provider, model, confirmed: agreed ? provider : undefined });
      show(d);
      setStatus(`Gespeichert. Ab jetzt antwortet ${d.providers.find((p) => p.id === d.provider).name}.`);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (!data) return error && <div className="alert" role="alert">{error}</div>;
  const chosen = data.providers.find((p) => p.id === provider);
  const changed = provider !== data.provider;
  const ask = changed && chosen.recipient && provider !== 'claude';
  const price = chosen.models?.find((m) => m.id === model)?.example;
  return (
    <form className="model-form" onSubmit={save}>
      {error && <div className="alert" role="alert">{error}</div>}
      <fieldset disabled={busy}>
        <legend>Dr. Assistant</legend>
        <p className="muted small">Wer im Chat antwortet, für alle Konten. Befunde und Arztberichte liest immer Claude.</p>
        {data.providers.map((p) => (
          <label key={p.id} className={p.ready ? '' : 'off'}>
            <input type="radio" name="anbieter" value={p.id} checked={provider === p.id} disabled={!p.ready} onChange={() => pick(p)} />
            <span>
              <b>{p.name}</b>{p.id === data.provider && <span className="muted small"> · aktiv</span>}
              <span className="line small">{p.recipient ? `Daten gehen an ${p.recipient}` : 'Daten bleiben auf deinem Rechner, kein Guthaben nötig'}</span>
              {!p.ready && <span className="line muted small">{p.error || <>Noch nicht eingerichtet: <code>{p.env}</code> in der .env eintragen und das Portal neu starten.</>}</span>}
            </span>
          </label>
        ))}
      </fieldset>
      {chosen.models && chosen.ready && (
        <div className="provider-detail">
          <label className="field"><span>Modell</span>
            <select className="input" value={model} disabled={busy} onChange={(e) => { setModel(e.target.value); setStatus(''); }}>
              {!chosen.models.some((m) => m.id === model) && <option value={model}>{model || 'Bitte wählen'}</option>}
              {chosen.models.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select></label>
          {chosen.recipient && price != null && <p className="muted small">{usd(price)} je Beispiel-Aufruf</p>}
          {chosen.privacy.map((t) => <p key={t} className="small">{t}</p>)}
          {chosen.privacy_url && <p className="small"><a className="link" href={chosen.privacy_url} target="_blank" rel="noreferrer">Regeln des Anbieters (englisch)</a></p>}
          {ask && (
            <label>
              <input type="checkbox" checked={agreed} disabled={busy} onChange={(e) => setAgreed(e.target.checked)} />
              <span>Bei jeder Frage dürfen Laborwerte, Apple-Durchschnitte und Zusammenfassungen von Arztberichten <b>an {chosen.recipient}</b> gehen. Jedes Konto stimmt danach für seine eigenen Daten selbst zu, auch deines.</span>
            </label>
          )}
        </div>
      )}
      <div className="row"><button className="btn primary" disabled={busy || (!changed && model === (data.model || '')) || (ask && !agreed)}>Speichern</button></div>
      <p className="small" role="status">{status}</p>
    </form>
  );
}
