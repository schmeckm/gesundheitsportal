import React, { useEffect, useRef, useState } from 'react';
import { Settings, X } from 'lucide-react';
import { api, fmtDate, post, put } from './api.js';
import { Formel } from './formula.jsx';
import { Betreiber } from './privacy.jsx';
import { AppleWeg } from './apple-weg.jsx';
import './accounts.css';
import './settings.css';

const usd = (n) => `USD ${n.toLocaleString('de-CH', { minimumFractionDigits: 2, maximumFractionDigits: 3 })}`;
const when = (ms) => (ms ? new Date(ms).toLocaleString('de-CH', { dateStyle: 'medium', timeStyle: 'short' }) : null);

// ---- Was dieser Stand kann. ----
function DieserStand() {
  return (
    <section className="model-form">
      <fieldset>
        <legend>Dieser Stand</legend>
        <p className="muted small">Kernfunktionen in diesem Release, im Browser oder als Web-App auf dem Handy. Wer das Portal auf dem eigenen Server startet, richtet es selbst ein. Der Betreiber muss dafür nicht dabei sein.</p>
        <ul className="stand-list small">
          <li>Befunde hochladen, prüfen und als Verlauf sehen</li>
          <li>Eigene Konten für die Familie, Passwort vergessen</li>
          <li>Apple Health: Datei im Browser hochladen. Das geht auch, wenn das Portal nur auf diesem PC läuft.</li>
          <li>Steht der KI-Schlüssel in der .env, gilt er für alle Konten. Fehlt er, trägt ihn ein Admin hier ein. Health Auto Export schaltest du hier ein. Das Handy muss das Portal dafür erreichen.</li>
          <li>Die native App für iPhone und Android baust du für deinen HTTPS-Server. Nur dort gibt es «Vom Telefon übernehmen». Im Browser kannst du unter «Handy verbinden» einen Einmalcode erzeugen, wenn du deine eigene Akte über HTTPS geöffnet hast.</li>
        </ul>
      </fieldset>
    </section>
  );
}

// ---- KI-Schlüssel: nach dem Start eintragen, ohne die .env nochmal zu öffnen ----
const KEY_MASK = '********';

function KiSchluessel() {
  const [data, setData] = useState(null);
  const [value, setValue] = useState('');
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { api('/api/admin/ai-key').then(setData).catch((e) => setError(e.message)); }, []);

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setStatus('');
    try {
      setData(await put('/api/admin/ai-key', { key: value }));
      setValue('');
      setEditing(false);
      setStatus('Gespeichert. Befunde können jetzt ausgelesen werden.');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function clear() {
    setBusy(true);
    setError('');
    setStatus('');
    try {
      setData(await api('/api/admin/ai-key', { method: 'DELETE' }));
      setValue('');
      setEditing(false);
      setStatus(data?.source === 'env' ? 'Der Eintrag in der .env gilt weiter.' : 'Schlüssel entfernt.');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const masked = !!data?.set && !editing;
  const typed = value.trim();

  return (
    <form className="model-form" onSubmit={save}>
      {error && <div className="alert" role="alert">{error}</div>}
      {data && (
        <fieldset disabled={busy}>
          <legend>KI-Schlüssel</legend>
          <p className="muted small">Einer für die ganze Installation und alle Familienmitglieder. Nur ein Admin trägt ihn ein. Den Schlüssel holst du in der Claude Console.</p>
          {data.source === 'env' && <p className="small">Eingetragen in der .env, endet auf {data.hint}. Er gilt für alle Konten. Zum Ändern die .env auf dem Server anpassen und neu starten.</p>}
          {data.source === 'settings' && <p className="small">In den Einstellungen eingetragen, endet auf {data.hint}. Er gilt für alle Konten.</p>}
          {!data.set && <p className="small">Noch kein Schlüssel. Ohne ihn speichert das Portal Befunde, liest sie aber nicht aus.</p>}
          <label className="field"><span>Schlüssel</span>
            <input className="input" type="password" autoComplete="off" readOnly={data.source === 'env' || masked} value={masked ? KEY_MASK : value} placeholder={data.set ? KEY_MASK : ''} onFocus={() => { if (data.source !== 'env' && data.set) { setEditing(true); setValue(''); setStatus(''); } }} onChange={(e) => { setEditing(true); setValue(e.target.value); setStatus(''); }} /></label>
          {data.source !== 'env' && (
            <div className="row">
              <button className="btn primary" disabled={busy || !typed || typed === KEY_MASK}>{data.set ? 'Ersetzen' : 'Speichern'}</button>
              {data.source === 'settings' && <button type="button" className="btn" onClick={clear}>Entfernen</button>}
            </div>
          )}
          <p className="small" role="status">{status}</p>
        </fieldset>
      )}
    </form>
  );
}

// ---- Health Auto Export: Schlüssel erzeugen, ohne die .env zu bearbeiten ----
function HealthAutoExport() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const url = `${window.location.origin}/api/import/apple`;
  useEffect(() => { api('/api/admin/import-apple').then(setData).catch((e) => setError(e.message)); }, []);

  async function run(action, done) {
    setBusy(true);
    setError('');
    setStatus('');
    try {
      setData(await post('/api/admin/import-apple', { action }));
      setStatus(done);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function copy(text, label) {
    try {
      await navigator.clipboard.writeText(text);
      setStatus(`${label} kopiert.`);
    } catch {
      setError('Kopieren hat nicht geklappt. Bitte den Text von Hand markieren.');
    }
  }

  return (
    <section className="model-form">
      {error && <div className="alert" role="alert">{error}</div>}
      {data && (
        <fieldset disabled={busy}>
          <legend>Health Auto Export · erstes Konto</legend>
          <AppleWeg />
          <p className="muted small">Die App Health Auto Export schickt Tageswerte an dieses Portal. Die eigene Heimakte-App braucht es dafür nicht. Dieser Schlüssel schreibt nur in die erste Akte. Persönliche Geräteschlüssel unter «Konto und Daten» bleiben unabhängig davon aktiv.</p>
          <p className="small">{data.active ? 'Eingeschaltet.' : 'Schlüssel für das erste Konto ausgeschaltet.'}</p>
          {data.active && (
            <>
              <p className="muted small">In Health Auto Export eine Automation «REST API» anlegen. Fürs iPhone die Tailscale-Adresse statt dieser Seite nehmen, falls du gerade localhost offen hast.</p>
              <div className="field"><span>URL</span><code className="token">{url}</code></div>
              <div className="row"><button type="button" className="btn" onClick={() => copy(url, 'URL')}>URL kopieren</button></div>
              <div className="field"><span>Header Authorization</span><code className="token">Bearer {data.token}</code></div>
              <div className="row"><button type="button" className="btn" onClick={() => copy(`Bearer ${data.token}`, 'Schlüssel')}>Schlüssel kopieren</button></div>
              <p className="muted small">Summarize Data einschalten, Zeitgruppe Day, Date Range Default. Der Schlüssel kann nur Tageswerte schreiben, nichts lesen.</p>
            </>
          )}
          <div className="row">
            {!data.active && <button type="button" className="btn primary" onClick={() => run('enable', 'Health Auto Export ist eingeschaltet.')}>Einschalten</button>}
            {data.active && <button type="button" className="btn" onClick={() => run('rotate', 'Neuer Schlüssel. In Health Auto Export den alten ersetzen.')}>Schlüssel erneuern</button>}
            {data.active && <button type="button" className="btn" onClick={() => run('disable', 'Health Auto Export ist ausgeschaltet.')}>Ausschalten</button>}
          </div>
          <p className="small" role="status">{status}</p>
        </fieldset>
      )}
    </section>
  );
}

function Land() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  useEffect(() => { api('/api/admin/country').then(setData).catch((e) => setError(e.message)); }, []);
  async function save(country) {
    setError('');
    setStatus('');
    try {
      setData(await put('/api/admin/country', { country }));
      setStatus(country ? `Gespeichert. Es gilt ${country === 'de' ? 'Deutschland' : 'die Schweiz'}.` : 'Keine Landeswahl. Der bisherige Stand bleibt.');
    } catch (e) { setError(e.message); }
  }
  return (
    <section className="model-form">
      {error && <div className="alert" role="alert">{error}</div>}
      {data && (
        <fieldset>
          <legend>Land</legend>
          <p className="muted small">Gilt für alle Konten. Steuert die Kennung im Medikationsplan: Schweiz GTIN oder Pharmacode, Deutschland PZN.</p>
          <label><input type="radio" name="land" checked={!data.country} onChange={() => save(null)} /> Noch nicht gewählt</label>
          <label><input type="radio" name="land" checked={data.country === 'ch'} onChange={() => save('ch')} /> Schweiz</label>
          <label><input type="radio" name="land" checked={data.country === 'de'} onChange={() => save('de')} /> Deutschland</label>
          <p className="small" role="status">{status}</p>
        </fieldset>
      )}
    </section>
  );
}

// ---- Letztes Backup, nur lesen. Der Dienst läuft neben dem Portal. ----
function BackupStand() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { api('/api/admin/backup').then(setData).catch((e) => setError(e.message)); }, []);
  return (
    <section className="model-form">
      {error && <div className="alert" role="alert">{error}</div>}
      {data && (
        <fieldset>
          <legend>Backup</legend>
          <p className="muted small">Der Backup-Dienst sichert Datenbank und Scans von allein. Hier siehst du, wann das zuletzt geklappt hat.</p>
          <p className="small">{data.last ? `Zuletzt am ${when(data.last)}` : 'Noch kein Backup.'}</p>
          {data.verified && <p className="small">Zuletzt geprüft am {when(data.verified)}</p>}
          <p className={`small${data.problem ? ' problem' : ''}`}>{data.problem || 'In Ordnung'}</p>
        </fieldset>
      )}
    </section>
  );
}

function BackupDatei() {
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  async function download() {
    setBusy(true);
    setError('');
    try {
      const blob = await api('/api/admin/backup/file', { blob: true });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'heimakte-backup.zip';
      a.click();
      URL.revokeObjectURL(a.href);
      setStatus('Backup-Datei gespeichert. Der Inhalt ist verschlüsselt.');
    } catch (e) { setError(e.message); }
    setBusy(false);
  }
  async function restore(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    setError('');
    try {
      const body = new FormData();
      body.append('file', file);
      const r = await api('/api/admin/backup/restore', { method: 'POST', body });
      setStatus(r.message);
    } catch (err) { setError(err.message); }
    setBusy(false);
  }
  return (
    <section className="model-form">
      <fieldset>
        <legend>Backup als Datei</legend>
        <p className="muted small">Für den Umzug oder den Einzelcontainer. Die Datei enthält Datenbank und Scans, verschlüsselt mit dem Schlüssel des Portals. Zum Einspielen denselben APP_ENCRYPTION_KEY behalten und danach neu starten.</p>
        {error && <div className="alert" role="alert">{error}</div>}
        <p><button className="btn" disabled={busy} onClick={download}>Backup herunterladen</button></p>
        <label className="field"><span>Backup einspielen</span><input type="file" accept=".zip,application/zip" disabled={busy} onChange={restore} /></label>
        <p className="small" role="status">{status}</p>
      </fieldset>
    </section>
  );
}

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
      <DieserStand />
      <Land />
      <BackupStand />
      <BackupDatei />
      <KiSchluessel />
      <HealthAutoExport />
      <KiModell />
      <ChatAnbieter />
      <Betreiber />
    </dialog>
  );
}

function KiModell() {
  const [data, setData] = useState(null);
  const [value, setValue] = useState('');
  const [tokens, setTokens] = useState(16000);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const show = (d) => { setData(d); setValue(d.current); setTokens(d.max_tokens); };
  useEffect(() => { api('/api/ai-costs/model').then(show).catch((e) => setError(e.message)); }, []);

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setStatus('');
    try {
      const d = await put('/api/ai-costs/model', { model: value, max_tokens: tokens });
      show(d);
      setStatus(`Gespeichert. Ab jetzt gilt ${d.models.find((m) => m.id === d.current).name}, Länge ${(d.max_tokens || tokens).toLocaleString('de-CH')} Tokens.`);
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
            <p className="muted small">Claude von Anthropic, für alle Konten: Befunde auslesen, Erklärungen, Empfehlungen und, wenn unten nichts anderes gewählt ist, Akte fragen.</p>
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
          <fieldset disabled={busy}>
            <legend>Länge der KI-Antwort</legend>
            <p className="muted small">Höchstzahl der Ausgabe-Tokens für alle Konten. Das Nachdenken des Modells zählt mit. Abgerechnet wird nur der tatsächliche Verbrauch. Befunde nutzen mindestens 64’000 Tokens und versuchen es bei Abschneiden noch einmal mit 128’000.</p>
            <label className="field"><span>Tokens</span>
              <select className="input" value={tokens} onChange={(e) => { setTokens(Number(e.target.value)); setStatus(''); }}>
                {(data.token_choices || [16000, 32000, 64000, 128000]).map((n) => <option key={n} value={n}>{n.toLocaleString('de-CH')}{n === 16000 ? ' · bisher' : n === 64000 ? ' · lange Befunde' : n === 128000 ? ' · Maximum der aktuellen Modelle' : ''}</option>)}
              </select></label>
          </fieldset>
          <div className="row"><button className="btn primary" disabled={busy || (value === data.current && tokens === data.max_tokens)}>Speichern</button></div>
          <p className="small" role="status">{status}</p>
          <p className="small muted">Beispiel-Aufruf: 10’000 Tokens Eingabe und 2’000 Ausgabe, der echte Verbrauch weicht ab. Preise vom {fmtDate(data.prices_as_of)}, ohne Steuern. <Formel id="ki-kosten" /></p>
        </>
      )}
    </form>
  );
}

// ---- Anbieter für Akte fragen. Vor einem Wechsel nach aussen muss die Weitergabe bestätigt werden. ----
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
        <legend>Akte fragen</legend>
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
