import React, { useEffect, useRef, useState } from 'react';
import { Coins, X } from 'lucide-react';
import { api, fmtDate, put } from './api.js';
import { Formel } from './formula.jsx';
import './accounts.css';
import './ai-costs.css';

const PURPOSE = { befund: 'Befunde auslesen', chat: 'Dr. Assistant', erklaerung: 'Erklärungen zu Werten', empfehlung: 'Empfehlungen' };
export const usd = (n) => (n > 0 && n < 0.01 ? 'unter USD 0.01' : `USD ${n.toLocaleString('de-CH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
const monthName = (m) => new Date(`${m}-01T12:00:00`).toLocaleDateString('de-CH', { month: 'long', year: 'numeric' });
const calls = (n) => `${n.toLocaleString('de-CH')} ${n === 1 ? 'Aufruf' : 'Aufrufe'}`;

// ---- KI-Kosten und Grenze pro Monat (nur Admins) ----
export function KiKosten({ onClose }) {
  const ref = useRef(null);
  const [data, setData] = useState(null);
  const [value, setValue] = useState('');
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const show = (d) => { setData(d); setValue(d.limit == null ? '' : String(d.limit)); };
  useEffect(() => { ref.current.showModal(); api('/api/ai-costs').then(show).catch((e) => setError(e.message)); }, []);

  async function save(limit) {
    setBusy(true);
    setError('');
    setStatus('');
    try {
      show(await put('/api/ai-costs/limit', { limit }));
      setStatus(limit == null ? 'Grenze ausgeschaltet.' : 'Grenze gespeichert.');
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  function submit(e) {
    e.preventDefault();
    const n = Number(value.trim().replace(',', '.'));
    if (!value.trim() || !Number.isFinite(n)) { setStatus(''); setError('Bitte einen Betrag eingeben, zum Beispiel 10.'); return; }
    save(n);
  }

  const reached = data?.limit != null && data.spent >= data.limit;
  return (
    <dialog ref={ref} className="dialog accounts" aria-labelledby="kosten-titel" onClose={onClose}>
      <div className="accounts-head">
        <h3 id="kosten-titel"><Coins size={17} /> KI-Kosten</h3>
        <button className="icon-btn" aria-label="Schliessen" onClick={() => ref.current.close()}><X size={18} /></button>
      </div>
      {error && <div className="alert" role="alert">{error}</div>}
      {data && (
        <>
          <p className="costs-total">{usd(data.spent)}</p>
          <p className="muted">geschätzt für {monthName(data.month)}{data.limit != null && `, Grenze ${usd(data.limit)}`} <Formel id="ki-kosten" /></p>
          {data.limit != null && <div className={`costs-bar${reached ? ' full' : ''}`} aria-hidden="true"><span style={{ width: `${Math.min(100, (data.spent / data.limit) * 100)}%` }} /></div>}
          {reached && <p><b>Die Grenze ist erreicht.</b> Neue KI-Aufrufe warten bis zum nächsten Monat oder bis du die Grenze änderst. Hochgeladene Befunde bleiben gespeichert.</p>}

          {data.by.length > 0 ? (
            <ul className="accounts-list">
              {data.by.map((r) => <li key={r.purpose} className="accounts-row"><span>{PURPOSE[r.purpose] || r.purpose} <span className="muted small">· {calls(r.calls)}</span></span><span>{usd(r.cost)}</span></li>)}
            </ul>
          ) : <p className="muted">In diesem Monat noch kein KI-Aufruf gezählt.</p>}

          <form className="costs-form" onSubmit={submit}>
            <label className="field"><span>Grenze pro Monat in US-Dollar{data.limit == null && ' (ausgeschaltet)'}</span>
              <input className="input" inputMode="decimal" placeholder="keine Grenze" value={value} onChange={(e) => setValue(e.target.value)} /></label>
            <div className="row">
              <button className="btn primary" disabled={busy}>Speichern</button>
              {data.limit != null && <button className="btn" type="button" disabled={busy} onClick={() => save(null)}>Ausschalten</button>}
            </div>
            <p className="small" role="status">{status}</p>
          </form>

          {data.earlier.length > 0 && (
            <details>
              <summary>Frühere Monate</summary>
              <ul className="accounts-list">
                {data.earlier.map((r) => <li key={r.month} className="accounts-row"><span>{monthName(r.month)} <span className="muted small">· {calls(r.calls)}</span></span><span>{usd(r.cost)}</span></li>)}
              </ul>
            </details>
          )}
          {data.unknown.length > 0 && <p className="small">Für {data.unknown.join(', ')} kennt das Portal keinen Preis und rechnet vorsichtshalber mit einem hohen.</p>}
          <p className="small muted">Schätzung aus dem gemeldeten Verbrauch und den Preisen vom {fmtDate(data.prices_as_of)}, ohne Steuern. Gezählt seit {fmtDate(data.since)}, alle Konten zusammen und ohne Inhalte. Die Summe je Konto steht unter «Verwaltung». Die lokale KI kostet nichts. Verbindlich ist die Abrechnung des Anbieters, für Claude in der <a className="link" href="https://platform.claude.com/" target="_blank" rel="noreferrer">Claude Console</a>.</p>
        </>
      )}
    </dialog>
  );
}
