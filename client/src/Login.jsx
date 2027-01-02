import React, { useEffect, useState } from 'react';
import { Fingerprint } from 'lucide-react';
import { Mark } from './Mark.jsx';
import { api } from './api.js';
import { supported, signIn } from './passkeys.jsx';
import { passkeyPlace } from './passkey-place.js';
import { isNativeApp } from './native.js';
import { ThemeToggle } from './theme-toggle.jsx';
import { PasswordField } from './password-field.jsx';

export default function Login({ onLogin, theme, onTheme }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [passkey, setPasskey] = useState(false); // gibt es für diese Adresse einen?
  const [step, setStep] = useState('login'); // login | forgot | code | done
  const [hint, setHint] = useState('');
  const [code, setCode] = useState('');
  const [next, setNext] = useState({ password: '', repeat: '' });
  useEffect(() => { if (supported()) api('/api/passkey').then((r) => setPasskey(r.available)).catch(() => {}); }, []);

  async function withPasskey() {
    setBusy(true);
    setError('');
    try {
      onLogin(await signIn());
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const me = await api('/api/login', {
        method: 'POST',
        body: JSON.stringify({ username, password }),
      });
      setPassword('');
      onLogin(me);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function askCode(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const r = await api('/api/password/forgot', { method: 'POST', body: JSON.stringify({ username }) });
      setHint(r.message);
      setStep('code');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function recover(e) {
    e.preventDefault();
    if (next.password !== next.repeat) return setError('Die beiden neuen Passwörter sind verschieden.');
    setBusy(true);
    setError('');
    try {
      await api('/api/password/recover', { method: 'POST', body: JSON.stringify({ username, code, next: next.password }) });
      setCode('');
      setNext({ password: '', repeat: '' });
      setStep('done');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const themeBtn = onTheme && <div className="login-theme"><ThemeToggle theme={theme} onTheme={onTheme} /></div>;

  if (step !== 'login') {
    return (
      <div className="login-wrap">
        <form className="card login-card" onSubmit={step === 'forgot' ? askCode : step === 'code' ? recover : (e) => e.preventDefault()}>
          <div className="login-icon"><Mark size={28} /></div>
          <h1>Passwort vergessen</h1>
          {step === 'forgot' && (
            <>
              <p className="muted">Benutzername eintragen. Liegt eine E-Mail beim Konto, kommt ein Code. Sonst setzt ein Admin das Passwort zurück. Die Daten bleiben.</p>
              <label className="field">
                <span>Benutzername</span>
                <input className="input" autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} required />
              </label>
            </>
          )}
          {step === 'code' && (
            <>
              <p className="muted">{hint}</p>
              <label className="field">
                <span>Code aus der E-Mail</span>
                <input className="input" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} required />
              </label>
              <PasswordField label="Neues Passwort, mindestens 10 Zeichen" autoComplete="new-password" minLength={10} value={next.password} onChange={(e) => setNext({ ...next, password: e.target.value })} />
              <PasswordField label="Neues Passwort wiederholen" autoComplete="new-password" value={next.repeat} onChange={(e) => setNext({ ...next, repeat: e.target.value })} />
            </>
          )}
          {step === 'done' && <p role="status">Passwort gespeichert. Du kannst dich jetzt anmelden.</p>}
          {error && <div className="alert">{error}</div>}
          {step === 'forgot' && <button className="btn primary" type="submit" disabled={busy}>{busy ? 'Bitte warten …' : 'Code anfordern'}</button>}
          {step === 'code' && <button className="btn primary" type="submit" disabled={busy}>{busy ? 'Bitte warten …' : 'Passwort speichern'}</button>}
          <button className="btn" type="button" onClick={() => { setStep('login'); setError(''); setHint(''); }}>Zurück zur Anmeldung</button>
          {themeBtn}
        </form>
      </div>
    );
  }

  return (
    <div className="login-wrap">
      <form className="card login-card" onSubmit={submit}>
        <div className="login-icon"><Mark size={28} /></div>
        <h1>Heimakte</h1>
        <p className="muted">Bitte anmelden. Die Sitzung bleibt auf diesem Gerät 7 Tage aktiv.</p>
        {passkey && (
          <>
            <button className="btn primary login-passkey" type="button" onClick={withPasskey} disabled={busy}><Fingerprint size={20} aria-hidden="true" /> {isNativeApp() ? 'Mit Gesicht anmelden' : 'Mit Gesicht oder Fingerabdruck anmelden'}</button>
            <p className="login-or"><span>oder mit Passwort</span></p>
          </>
        )}
        <label className="field">
          <span>Benutzername</span>
          <input className="input" autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} required />
        </label>
        <PasswordField label="Passwort" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        {error && <div className="alert" role="alert">{error}</div>}
        <button className={passkey ? 'btn' : 'btn primary'} type="submit" disabled={busy}>{busy ? 'Anmelden …' : 'Anmelden'}</button>
        <button className="btn ghost" type="button" onClick={() => { setStep('forgot'); setError(''); }}>Passwort vergessen</button>
        {!passkeyPlace(window.location) && <p className="small muted">Mit Gesicht oder Fingerabdruck kannst du dich hier nicht anmelden. Dafür muss das Portal über eine https-Adresse mit Namen geöffnet sein, oder auf dem Rechner selbst über <code>localhost</code>. Das Passwort geht immer.</p>}
        {themeBtn}
      </form>
    </div>
  );
}
