import React, { useEffect, useState } from 'react';
import { Fingerprint, Lock } from 'lucide-react';
import { api } from './api.js';
import { supported, signIn } from './passkeys.jsx';

export default function Login({ onLogin }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [passkey, setPasskey] = useState(false); // gibt es für diese Adresse einen?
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

  return (
    <div className="login-wrap">
      <form className="card login-card" onSubmit={submit}>
        <div className="login-icon"><Lock size={22} /></div>
        <h1>Gesundheitsportal</h1>
        <p className="muted">Bitte anmelden. Die Sitzung bleibt auf diesem Gerät 7 Tage aktiv.</p>
        <label className="field">
          <span>Benutzername</span>
          <input className="input" autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} required />
        </label>
        <label className="field">
          <span>Passwort</span>
          <input className="input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </label>
        {error && <div className="alert">{error}</div>}
        <button className="btn primary" type="submit" disabled={busy}>{busy ? 'Anmelden …' : 'Anmelden'}</button>
        {passkey && <button className="btn" type="button" onClick={withPasskey} disabled={busy}><Fingerprint size={16} /> Mit Passkey anmelden</button>}
      </form>
    </div>
  );
}
