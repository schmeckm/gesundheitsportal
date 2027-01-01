import React, { useEffect, useRef, useState } from 'react';
import { Fingerprint, Trash2, X } from 'lucide-react';
import { browserSupportsWebAuthn, startAuthentication, startRegistration } from '@simplewebauthn/browser';
import { api, post } from './api.js';
import './accounts.css';

const isIp = /^(\d{1,3}\.){3}\d{1,3}$|^\[/.test(window.location.hostname);
export const supported = () => browserSupportsWebAuthn() && !isIp;

const day = (ms) => new Date(ms).toLocaleDateString('de-CH', { dateStyle: 'medium' });
// Fehler des Browsers in verständliche Worte
const readable = (e) => {
  if (e.name === 'InvalidStateError') return new Error('Auf diesem Gerät ist schon ein Passkey eingerichtet.');
  if (e.name === 'NotAllowedError' || e.name === 'AbortError') return new Error('Abgebrochen oder zu lange gewartet.');
  return e;
};

export async function signIn() {
  const optionsJSON = await post('/api/passkey/options', {});
  const response = await startAuthentication({ optionsJSON }).catch((e) => { throw readable(e); });
  return post('/api/passkey/login', response);
}

// Nur das Einrichten, für den Assistenten
export function PasskeyNeu({ username, onDone }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function add(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const optionsJSON = await post('/api/passkeys/options', { password });
      const response = await startRegistration({ optionsJSON }).catch((err) => { throw readable(err); });
      await post('/api/passkeys', { response, name: '' });
      onDone();
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }
  return (
    <form onSubmit={add}>
      <input type="text" autoComplete="username" value={username} readOnly hidden />
      <label className="field"><span>Dein Passwort zur Bestätigung</span>
        <input className="input" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></label>
      {error && <div className="alert" role="alert">{error}</div>}
      <button className="btn" disabled={busy || !password}><Fingerprint size={15} /> {busy ? 'Bitte am Gerät bestätigen …' : 'Passkey einrichten'}</button>
    </form>
  );
}

// ---- Passkeys einrichten und entfernen ----
export function Passkeys({ username, onClose }) {
  const ref = useRef(null);
  const [list, setList] = useState([]);
  const [f, setF] = useState({ name: '', password: '' });
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { ref.current.showModal(); api('/api/passkeys').then(setList).catch((e) => setError(e.message)); }, []);

  async function run(work, done) {
    setBusy(true);
    setError('');
    setStatus('');
    try {
      setList(await work());
      setStatus(done);
      setF({ name: '', password: '' });
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  const add = (e) => {
    e.preventDefault();
    run(async () => {
      const optionsJSON = await post('/api/passkeys/options', { password: f.password });
      const response = await startRegistration({ optionsJSON }).catch((err) => { throw readable(err); });
      return post('/api/passkeys', { response, name: f.name });
    }, 'Passkey eingerichtet. Beim nächsten Anmelden kannst du ihn statt des Passworts benutzen.');
  };

  return (
    <dialog ref={ref} className="dialog accounts" aria-labelledby="passkey-titel" onClose={onClose}>
      <div className="accounts-head">
        <h3 id="passkey-titel"><Fingerprint size={17} /> Passkeys</h3>
        <button className="icon-btn" aria-label="Schliessen" onClick={() => ref.current.close()}><X size={18} /></button>
      </div>
      <p className="small muted">Mit einem Passkey meldest du dich per Fingerabdruck, Gesicht oder Geräte-PIN an. Fingerabdruck und Gesicht bleiben auf deinem Gerät. Dein Passwort gilt weiter, falls das Gerät einmal fehlt.</p>
      {error && <div className="alert" role="alert">{error}</div>}
      <div role="status">{status && <p className="small">{status}</p>}</div>

      {list.length > 0 && (
        <ul className="accounts-list" aria-label="Eingerichtete Passkeys">
          {list.map((k) => (
            <li key={k.id}>
              <div className="accounts-row">
                <span><b>{k.name}</b><br /><span className="muted small">für {k.rp_id}, seit {day(k.created_at)}{k.last_used_at ? `, zuletzt benutzt ${day(k.last_used_at)}` : ', noch nie benutzt'}</span></span>
                <button className="btn danger" disabled={busy} onClick={() => run(() => post(`/api/passkeys/${k.id}/delete`, {}), `${k.name} entfernt. Du kannst ihn auch auf dem Gerät löschen.`)} aria-label={`${k.name} entfernen`}><Trash2 size={15} /> Entfernen</button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {supported() ? (
        <form className="share-form" onSubmit={add}>
          <input type="text" autoComplete="username" value={username} readOnly hidden />
          <label className="field"><span>Name, damit du ihn wiedererkennst</span>
            <input className="input" maxLength={60} placeholder="zum Beispiel Laptop" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
          <label className="field"><span>Dein Passwort zur Bestätigung</span>
            <input className="input" type="password" autoComplete="current-password" required value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></label>
          <button className="btn primary" disabled={busy || !f.password}><Fingerprint size={15} /> {busy ? 'Bitte am Gerät bestätigen …' : 'Passkey einrichten'}</button>
          <p className="small muted">Ein Passkey gilt nur für die Adresse {window.location.hostname}. Zieht das Portal auf einen Server um, richtest du dort einen neuen ein.</p>
        </form>
      ) : (
        <p>Passkeys gehen nur, wenn das Portal über https oder über <code>localhost</code> geöffnet ist und der Browser sie unterstützt.</p>
      )}
    </dialog>
  );
}
