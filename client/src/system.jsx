import React, { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { api, post } from './api.js';
import { Sheet } from './add.jsx';
import './accounts.css';
import './system.css';

const LIGHT = { gruen: 'In Ordnung', gelb: 'Bei Gelegenheit ansehen', rot: 'Bitte jetzt handeln' };
const OVERALL = { gruen: 'Alles in Ordnung', gelb: 'Läuft, etwas braucht deine Aufmerksamkeit', rot: 'Hier musst du etwas tun' };

// ---- Zustand des Portals und neue Version (nur Admins). Backup als Datei: Einstellungen. ----
export function SystemSeite({ onClose }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [update, setUpdate] = useState(null);
  const load = () => api('/api/admin/system').then(setData).catch((e) => setError(e.message));
  useEffect(() => { load(); }, []);
  return (
    <Sheet label="Systemzustand" onClose={onClose}>
      <div className="system">
        <h3>Systemzustand</h3>
        {error && <div className="alert" role="alert">{error}</div>}
        {data && (
          <>
            <p className="connect-state" role="status"><span className={`light ${data.level}`} />{OVERALL[data.level]}</p>
            <ul className="system-parts">
              {data.parts.map((p) => (
                <li key={p.id}><span className={`light ${p.level}`} role="img" aria-label={LIGHT[p.level]} /><div><b>{p.name}</b><p className="small">{p.text}</p>{p.todo && <p className="small todo">{p.todo}</p>}</div></li>
              ))}
            </ul>
            <div className="numbers">
              <div><b>{data.numbers.measurements.toLocaleString('de-CH')}</b><span>Messwerte</span></div>
              <div><b>{data.numbers.documents.toLocaleString('de-CH')}</b><span>Dokumente</span></div>
              <div><b>{data.numbers.workouts.toLocaleString('de-CH')}</b><span>Trainings</span></div>
              <div><b>{data.numbers.memory_mb} MB</b><span>Arbeitsspeicher</span></div>
            </div>
            {data.updates && (
              <>
                <h4>Neue Version</h4>
                <button className="btn" onClick={() => { setUpdate({ text: 'Sucht …' }); post('/api/admin/update-check', {}).then(setUpdate).catch((e) => setUpdate({ error: e.message })); }}><RefreshCw size={15} /> Nach neuer Version suchen</button>
                <div role="status">
                  {update && <p>{update.text || update.error || (update.newer ? `Version ${update.latest} ist da, du hast ${update.current}. Mach zuerst ein Backup und aktualisiere dann bei deinem Anbieter oder auf deinem Gerät. Die Anleitung heisst «Aktualisieren».` : `Du hast die neuste Version (${update.current}).`)}</p>}
                  {update?.newer && update.notes && <p className="small" style={{ whiteSpace: 'pre-wrap' }}>{update.notes}</p>}
                </div>
              </>
            )}
          </>
        )}
      </div>
    </Sheet>
  );
}
