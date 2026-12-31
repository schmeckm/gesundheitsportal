import React, { useEffect, useRef, useState } from 'react';
import { X, Check } from 'lucide-react';
import { api, post, fmtDate } from './api.js';
import { werte } from './cards-b.jsx';

const befunde = (n) => (n === 1 ? '1 Befund' : `${n} Befunde`);
const mitWerten = (n) => (n === 1 ? '1 Wert' : `${n} Werten`);
const range = (r) => (r.ref_low || r.ref_high ? `${r.ref_low || '–'} bis ${r.ref_high || '–'}` : '–');

// ---- Vorschau für einen Ornament-Export: alle Befunde auf einen Blick, bevor etwas zählt ----
export function OrnamentVorschau({ onReview, onChange, onClose }) {
  const ref = useRef(null);
  const [items, setItems] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);

  const load = () => api('/api/ornament').then(setItems).catch((e) => setError(e.message));
  useEffect(() => { ref.current.showModal(); load(); }, []);

  const ready = (items || []).filter((i) => i.ready);
  const open = (items || []).filter((i) => !i.ready);
  const sum = (list, k) => list.reduce((a, i) => a + i[k], 0);

  async function confirm() {
    setBusy(true);
    setError('');
    try {
      const r = await post('/api/ornament/confirm', { ids: ready.map((i) => i.id) });
      setResult(r);
      onChange();
      await load();
    } catch (e) {
      setError(e.message);
    }
    setBusy(false);
  }

  return (
    <dialog ref={ref} className="dialog ornament" aria-labelledby="ornament-titel" onCancel={(e) => { e.preventDefault(); if (!busy) onClose(); }}>
      <header className="review-head">
        <h3 id="ornament-titel">Befunde aus Ornament</h3>
        <button className="icon-btn plain" onClick={onClose} disabled={busy} aria-label="Schliessen"><X size={20} /></button>
      </header>
      <div className="ornament-body">
        <div role="status">
          {result && <p><b>{befunde(result.confirmed)} mit {mitWerten(result.values)} übernommen.</b>{result.duplicates > 0 && ` ${werte(result.duplicates)} doppelt, nur einmal gezählt.`}</p>}
        </div>
        {!items && !error && <p className="muted">Lade …</p>}
        {items && !items.length && !result && <p className="muted">Alle Befunde aus Ornament sind geprüft.</p>}
        {items?.length > 0 && (
          <p className="small muted">Gleiche Werte vom gleichen Tag zählen nur einmal. Die Referenzbereiche stammen von Ornament, nicht vom Labor.</p>
        )}
        {[[open, 'Bitte einzeln prüfen'], [ready, 'Bereit zum Übernehmen']].map(([list, title]) => list.length > 0 && (
          <section key={title}>
            <h3>{title} ({list.length})</h3>
            {[...list].reverse().map((i) => (
              <div key={i.id} className="ornament-item">
                <details>
                  <summary>
                    <b>{fmtDate(i.doc_date)}</b> {i.lab || 'Labor nicht angegeben'}
                    <span className="muted small"> {werte(i.values)}{i.duplicates > 0 && `, ${i.duplicates} doppelt`}</span>
                    {i.differing > 0 && <span className="ornament-warn small">{i.differing === 1 ? '1 abweichendes Ergebnis' : `${i.differing} abweichende Ergebnisse`} am selben Tag</span>}
                    {i.warning && <span className="ornament-warn small">{i.warning}</span>}
                  </summary>
                  <div className="table-wrap"><table className="small">
                    <thead><tr><th>Name</th><th>Wert</th><th>Einheit</th><th>Referenz</th><th /></tr></thead>
                    <tbody>{i.rows.map((r, n) => (
                      <tr key={n} className={r.removed ? 'removed' : ''}>
                        <td>{r.parameter}</td><td>{r.value}</td><td>{r.unit}</td><td>{range(r)}</td>
                        <td>{r.known && r.removed ? 'doppelt' : r.removed ? 'gestrichen' : r.others.length ? `Schon da: ${r.others.join(', ')}` : ''}</td>
                      </tr>
                    ))}</tbody>
                  </table></div>
                </details>
                <button className="btn" onClick={() => onReview(i.id)} disabled={busy} aria-label={`Befund vom ${fmtDate(i.doc_date)} einzeln prüfen`}>Prüfen</button>
              </div>
            ))}
          </section>
        ))}
      </div>
      <footer className="review-foot">
        {error && <div className="alert" role="alert">Fehler: {error}</div>}
        <div className="row">
          <span className="grow" />
          <button className="btn" onClick={onClose} disabled={busy}>{items && !items.length ? 'Fertig' : 'Später'}</button>
          {ready.length > 0 && <button className="btn primary" onClick={confirm} disabled={busy}><Check size={15} /> {befunde(ready.length)} mit {mitWerten(sum(ready, 'values'))} übernehmen</button>}
        </div>
      </footer>
    </dialog>
  );
}
