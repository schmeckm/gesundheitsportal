import React, { useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';
import { Mark } from './Mark.jsx';
import { forgetPortal, pairCode, portalUrl, rememberPortal, savedPortal } from './native.js';
import { applyTheme, savedTheme } from './theme.js';

export function PortalAdresse() {
  const [url, setUrl] = useState(savedPortal);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [theme, setTheme] = useState(savedTheme);

  function open(target, pair) {
    rememberPortal(target);
    location.replace(pair ? `${target}/#pair=${pair}` : `${target}/`);
  }

  useEffect(() => {
    const saved = savedPortal();
    if (!saved) return;
    try { open(portalUrl(saved), ''); } catch { forgetPortal(); }
  }, []);

  function submit(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      open(portalUrl(url), pairCode(code));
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
        <p>Die App lädt dein selbst gehostetes Portal. Die Adresse bleibt auf diesem Gerät.</p>
        <label className="small" htmlFor="portal-url">Adresse</label>
        <input id="portal-url" type="url" inputMode="url" autoCapitalize="none" autoCorrect="off" placeholder="https://portal.example" value={url} onChange={(e) => setUrl(e.target.value)} />
        <label className="small" htmlFor="portal-pair">Kopplungscode, falls vorhanden</label>
        <input id="portal-pair" type="text" autoCapitalize="none" autoCorrect="off" value={code} onChange={(e) => setCode(e.target.value)} />
        {error && <div className="alert" role="alert">{error}</div>}
        <button className="btn primary" type="submit" disabled={busy}>Öffnen</button>
        <button className="btn ghost" type="button" onClick={() => { const next = theme === 'hell' ? 'dunkel' : 'hell'; applyTheme(next); setTheme(next); }}>{theme === 'hell' ? <Moon size={16} /> : <Sun size={16} />} {theme === 'hell' ? 'Dunkle Ansicht' : 'Helle Ansicht'}</button>
      </form>
    </div>
  );
}
