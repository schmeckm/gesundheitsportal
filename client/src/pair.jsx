import React, { useEffect, useState } from 'react';
import { api, post } from './api.js';

export function HandyVerbinden({ onClose }) {
  const [pair, setPair] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    if (!pair) return;
    function tick() {
      const remaining = Math.ceil((pair.until - Date.now()) / 1000);
      if (remaining <= 0) setPair(null);
      setSeconds(Math.max(0, remaining));
    }
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [pair]);
  async function start() {
    if (busy) return;
    setError('');
    setBusy(true);
    const now = Date.now();
    try {
      const result = await post('/api/pair', {});
      setPair({ code: result.code, until: now + result.expires_in * 1000 });
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }
  return (
    <div className="login-wrap">
      <div className="card login-card">
        <h1>Handy verbinden</h1>
        <p>Prüfe, dass in der App <b style={{ overflowWrap: 'anywhere' }}>{location.origin}</b> steht. Gib den Code nur dort ein. Er gewährt Zugriff auf dein Konto und gilt einmal für zwei Minuten.</p>
        {pair ? (
          <>
            <p style={{ overflowWrap: 'anywhere' }}>Code <b>{pair.code}</b></p>
            <p className="small">Noch {seconds} Sekunden gültig. Schliessen blendet den Code nur aus.</p>
          </>
        ) : <button className="btn primary" type="button" disabled={busy} onClick={start}>Code erzeugen</button>}
        {error && <div className="alert" role="alert">{error}</div>}
        <button className="btn" type="button" onClick={onClose}>Schliessen</button>
      </div>
    </div>
  );
}

export function PairClaim({ code, onLogin, onCancel }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function claim() {
    setBusy(true);
    setError('');
    try {
      onLogin(await api('/api/pair/claim', { method: 'POST', body: JSON.stringify({ code }) }));
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }
  return (
    <div className="login-wrap">
      <div className="card login-card">
        <h1>Handy verbinden</h1>
        <p>Dieses Gerät übernimmt die Anmeldung vom Portal. Der Code gilt nur einmal.</p>
        {error && <div className="alert" role="alert">{error}</div>}
        <button className="btn primary" type="button" disabled={busy} onClick={claim}>Verbinden</button>
        <button className="btn" type="button" disabled={busy} onClick={onCancel}>Zur normalen Anmeldung</button>
      </div>
    </div>
  );
}
