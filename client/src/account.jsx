import { HealthDevices } from './HealthDevices.jsx';
import React, { useEffect, useState } from 'react';
import { Download, LogOut, Trash2 } from 'lucide-react';
import { api, post } from './api.js';
import { Bestaetigen } from './accounts.jsx';

const when = (ms) => (ms ? new Date(ms).toLocaleString('de-CH', { dateStyle: 'medium', timeStyle: 'short' }) : 'unbekannt');
const device = (ua) => {
  if (!ua) return 'Unbekanntes Gerät';
  if (/iPhone|iPad/.test(ua)) return 'iPhone oder iPad';
  if (/Android/.test(ua)) return 'Android';
  if (/Windows/.test(ua)) return 'Windows';
  if (/Mac OS/.test(ua)) return 'Mac';
  return ua.slice(0, 40);
};

export function KontoDaten({ me, onClose, onLogout }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [ask, setAsk] = useState(null);
  const load = () => api('/api/sessions').then(setData).catch((e) => setError(e.message));
  useEffect(() => { load(); }, []);

  async function download() {
    setError('');
    try {
      const blob = await api('/api/account/export', { blob: true });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'heimakte-export.zip';
      a.click();
      URL.revokeObjectURL(a.href);
    } catch (e) { setError(e.message); }
  }

  return (
    <div className="accounts">
      <h3>Konto und Daten</h3>
      {error && <div className="alert" role="alert">{error}</div>}
      {status && <p className="small" role="status">{status}</p>}

      <h4>Eigene Daten</h4>
      <p className="small muted">Die Datei enthält deine Einträge und die Befunde im Original. Bewahre sie sicher auf.</p>
      <button className="btn" onClick={download}><Download size={16} /> Daten exportieren</button>

      {me.person === me.account && <HealthDevices />}

      <h4>Sitzungen</h4>
      {data?.sessions.map((s) => (
        <p key={s.id} className="accounts-row">
          <span><b>{s.current ? 'Dieses Gerät' : device(s.user_agent)}</b><br /><span className="muted small">seit {when(s.created_at)}, zuletzt {when(s.last_seen)}</span></span>
          {!s.current && <button className="btn" onClick={() => post('/api/sessions/end', { id: s.id }).then(load).catch((e) => setError(e.message))}>Beenden</button>}
        </p>
      ))}
      <button className="btn" onClick={() => setAsk({ what: 'others' })}>Andere Sitzungen beenden</button>

      <h4>Anmeldungen</h4>
      {data?.history.map((h, i) => <p key={i} className="small">{when(h.at)} · {h.ok ? 'gelungen' : 'fehlgeschlagen'} · {device(h.user_agent)}</p>)}

      {!me.owner && (
        <>
          <h4>Konto löschen</h4>
          <p className="small muted">Löscht dein Konto und deine Akte. In Backups können Stände noch eine Weile bleiben.</p>
          <button className="btn danger" onClick={() => setAsk({ what: 'delete' })}><Trash2 size={16} /> Konto selbst löschen</button>
        </>
      )}
      {me.owner && <p className="small muted">Das erste Konto lässt sich nicht selbst löschen.</p>}

      {ask?.what === 'others' && <Bestaetigen text="Die anderen Geräte müssen sich neu anmelden." label="Beenden" onCancel={() => setAsk(null)} onOk={(password) => post('/api/sessions/end-others', { password }).then(() => { setAsk(null); setStatus('Andere Sitzungen sind beendet.'); load(); }).catch((e) => setError(e.message))} />}
      {ask?.what === 'delete' && <Bestaetigen text="Dein Konto und deine Akte werden gelöscht. Das lässt sich hier nicht rückgängig machen." label="Endgültig löschen" danger onCancel={() => setAsk(null)} onOk={(password) => post('/api/account/delete', { password }).then(() => onLogout()).catch((e) => setError(e.message))} />}
      <p><button className="btn" onClick={onClose}><LogOut size={16} /> Schliessen</button></p>
    </div>
  );
}
