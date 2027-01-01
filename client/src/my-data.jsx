import React, { useEffect, useState } from 'react';
import { Download, LogOut } from 'lucide-react';
import { api, post } from './api.js';
import { Sheet } from './add.jsx';
import { Bestaetigen } from './accounts.jsx';
import { saveBlob, waitAndReload } from './system.jsx';
import './accounts.css';
import './system.css';

const when = (ms) => new Date(ms).toLocaleString('de-CH', { dateStyle: 'medium', timeStyle: 'short' });

// ---- Angemeldete Geräte, alle Daten herunterladen, Konto löschen ----
export function MeineDaten({ me, onClose }) {
  const [list, setList] = useState([]);
  const [ask, setAsk] = useState(null); // 'export' | 'delete'
  const [word, setWord] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  useEffect(() => { api('/api/sessions').then(setList).catch((e) => setError(e.message)); }, []);
  const run = async (fn) => {
    setBusy(true);
    setError('');
    setStatus('');
    try { await fn(); } catch (e) { setError(e.message); } finally { setBusy(false); }
  };
  const download = (password) => run(async () => {
    saveBlob(await api('/api/my-data/export', { method: 'POST', body: JSON.stringify({ password }), blob: true }), 'meine-gesundheitsdaten.zip');
    setAsk(null);
    setStatus('Heruntergeladen. Die Datei ist nicht verschlüsselt, bewahre sie sicher auf.');
  });
  const remove = (password) => run(async () => {
    const r = await post('/api/my-data/delete', { confirm: word, password });
    if (!r.wiped) return window.location.reload();
    setAsk(null);
    setStatus(r.restarts ? 'Alles ist gelöscht. Das Portal startet neu …' : 'Alles wird beim nächsten Start gelöscht. Bitte starte das Portal jetzt von Hand neu.');
    return r.restarts && waitAndReload();
  });

  return (
    <Sheet label="Meine Daten und Geräte" locked={busy} onClose={onClose}>
      <div className="system">
        <h3>Meine Daten und Geräte</h3>
        {error && <div className="alert" role="alert">{error}</div>}
        <div role="status">{status && <p>{status}</p>}</div>

        <h4>Hier bist du angemeldet</h4>
        <ul className="accounts-list">
          {list.map((s) => (
            <li key={s.id}><div className="accounts-row">
              <span><b>{s.label}</b>{s.current && ' (dieses Gerät)'}<br /><span className="muted small">{s.seen ? `Zuletzt aktiv ${when(s.seen)}` : 'Letzte Aktivität nicht bekannt'}</span></span>
              {!s.current && <button className="btn" disabled={busy} onClick={() => run(async () => setList(await post(`/api/sessions/${s.id}/delete`, {})))} aria-label={`${s.label} abmelden`}><LogOut size={15} /> Abmelden</button>}
            </div></li>
          ))}
        </ul>
        {list.length > 1 && <button className="btn" disabled={busy} onClick={() => run(async () => setList(await post('/api/sessions/others', {})))}>Alle anderen abmelden</button>}

        <h4>Alle meine Daten herunterladen</h4>
        <p className="small">Eine Zip-Datei mit allem aus deinem Konto: jede Tabelle als Textdatei und deine Befunde im Original.</p>
        {ask === 'export' ? <Bestaetigen text="Die Datei ist nicht verschlüsselt. Lade sie nur auf ein Gerät, das dir gehört." label="Herunterladen" busy={busy} onOk={download} onCancel={() => setAsk(null)} />
          : <button className="btn" onClick={() => setAsk('export')}><Download size={15} /> Herunterladen</button>}

        <h4>{me.owner ? 'Portal löschen' : 'Mein Konto löschen'}</h4>
        <p className="small">{me.owner
          ? 'Dein Konto ist das erste auf diesem Portal. Löschst du es, verschwindet alles: Werte, Befunde, Einstellungen und der Schlüssel. Backups an anderen Orten bleiben, bis du sie selbst löschst.'
          : 'Alle deine Werte, Befunde und Einträge verschwinden endgültig. In älteren Backups des Betreibers bleiben sie, bis diese ablaufen.'}</p>
        {ask === 'delete' ? (
          <>
            <label className="field"><span>Zur Bestätigung LÖSCHEN eintippen</span><input className="input" value={word} autoComplete="off" onChange={(e) => setWord(e.target.value)} /></label>
            <Bestaetigen danger text="Das lässt sich nicht rückgängig machen." label="Endgültig löschen" busy={busy || word !== 'LÖSCHEN'} onOk={remove} onCancel={() => setAsk(null)} />
          </>
        ) : <button className="btn danger" onClick={() => setAsk('delete')}>Löschen …</button>}
      </div>
    </Sheet>
  );
}
