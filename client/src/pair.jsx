import React, { useState } from 'react';
import { api, post } from './api.js';

export function HandyVerbinden({ onClose }) {
  const [pair, setPair] = useState(null);
  const [error, setError] = useState('');
  async function start() {
    setError('');
    try { setPair(await post('/api/pair', {})); } catch (err) { setError(err.message); }
  }
  const link = pair ? `${location.origin}/#pair=${pair.code}` : '';
  return (
    <div className="login-wrap">
      <div className="card login-card">
        <h1>Handy verbinden</h1>
        <p>Öffne diesen Link auf dem Handy oder scanne ihn später mit der App. Der Code gilt zwei Minuten und nur einmal.</p>
        {pair ? (
          <>
            <p className="small">Code: <b>{pair.code}</b></p>
            <p className="small" style={{ overflowWrap: 'anywhere' }}>{link}</p>
          </>
        ) : <button className="btn primary" type="button" onClick={start}>Code erzeugen</button>}
        {error && <div className="alert" role="alert">{error}</div>}
        <button className="btn" type="button" onClick={onClose}>Schliessen</button>
      </div>
    </div>
  );
}

export function PairClaim({ code, onLogin }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function claim() {
    setBusy(true);
    setError('');
    try {
      onLogin(await api('/api/pair/claim', { method: 'POST', body: JSON.stringify({ code }) }));
      history.replaceState(null, '', location.pathname);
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
      </div>
    </div>
  );
}
