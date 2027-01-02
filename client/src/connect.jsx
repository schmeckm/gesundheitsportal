import React, { useEffect, useState } from 'react';
import { Mark } from './Mark.jsx';
import { pairCode, portalUrl } from './native.js';
import { applyTheme, savedTheme } from './theme.js';
import { ThemeToggle } from './theme-toggle.jsx';

export function PortalAdresse() {
  const [url, setUrl] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [theme, setTheme] = useState(savedTheme);

  useEffect(() => {
    let live = true;
    fetch('/portal.json').then(r => r.json()).then(data => {
      if (live) setUrl(portalUrl(data.origin));
    }).catch(() => {
      if (live) setError('Portaladresse fehlt. Die App mit npm run cap:sync und deiner HTTPS-Adresse neu bauen.');
    });
    return () => { live = false; };
  }, []);

  function submit(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const target = portalUrl(url);
      const pair = pairCode(code);
      location.replace(pair ? `${target}/#pair=${pair}` : `${target}/`);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <div className="login-wrap">
      <form className="card login-card" onSubmit={submit}>
        <div className="login-icon"><Mark size={28} /></div>
        <h1>Heimakte verbinden</h1>
        <p>Prüfe vor der Anmeldung, ob dies dein Portal ist.</p>
        <p style={{ overflowWrap: 'anywhere' }}><strong>{url || (error ? '' : 'Lade Adresse …')}</strong></p>
        <label className="small" htmlFor="portal-pair">Kopplungscode, falls vorhanden</label>
        <input id="portal-pair" type="password" autoComplete="off" maxLength={32} autoCapitalize="none" autoCorrect="off" value={code} onChange={(e) => setCode(e.target.value)} />
        {error && <div className="alert" role="alert">{error}</div>}
        <button className="btn primary" type="submit" disabled={busy || !url}>Öffnen</button>
        <div className="login-theme"><ThemeToggle theme={theme} onTheme={(t) => { applyTheme(t); setTheme(t); }} /></div>
      </form>
    </div>
  );
}
