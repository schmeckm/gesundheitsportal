import React, { useEffect, useRef, useState } from 'react';
import { Download, RefreshCw, Upload } from 'lucide-react';
import { api, post } from './api.js';
import { Sheet } from './add.jsx';
import './accounts.css';
import './system.css';

const LIGHT = { gruen: 'In Ordnung', gelb: 'Bei Gelegenheit ansehen', rot: 'Bitte jetzt handeln' };
const OVERALL = { gruen: 'Alles in Ordnung', gelb: 'Läuft, etwas braucht deine Aufmerksamkeit', rot: 'Hier musst du etwas tun' };

export function saveBlob(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

// Wartet nach dem Zurückholen oder Löschen, bis das Portal wieder da ist, und lädt dann neu
export async function waitAndReload() {
  await new Promise((r) => { setTimeout(r, 3000); });
  for (let i = 0; i < 60; i++) {
    try { if ((await fetch('/readyz', { cache: 'no-store' })).ok) return window.location.reload(); } catch { /* startet noch */ }
    await new Promise((r) => { setTimeout(r, 2000); });
  }
  return undefined;
}

// ---- Zustand des Portals, Backup, neue Version (nur Admins) ----
export function SystemSeite({ me, onClose }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [update, setUpdate] = useState(null);
  const [busy, setBusy] = useState(false); // solange nicht schliessen
  const load = () => api('/api/admin/system').then(setData).catch((e) => setError(e.message));
  useEffect(() => { load(); }, []);
  return (
    <Sheet label="System und Backup" locked={busy} onClose={onClose}>
      <div className="system">
        <h3>System und Backup</h3>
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
            {me.owner ? <><h4>Backup herunterladen</h4><BackupErstellen onDone={load} onBusy={setBusy} /><BackupZurueck onBusy={setBusy} /></> : <p className="small muted">Das Backup macht, wer das Portal eingerichtet hat. Es enthält die Akten aller Konten.</p>}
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

const Secret = ({ label, value, onChange, auto, ...rest }) => (
  <label className="field"><span>{label}</span><input className="input" type="password" autoComplete={auto} value={value} onChange={(e) => onChange(e.target.value)} required {...rest} /></label>
);

export function BackupErstellen({ onDone, onBusy }) {
  const [f, setF] = useState({ passphrase: '', repeat: '', password: '' });
  const [state, setState] = useState({ busy: false, error: '', done: false });
  const set = (k) => (v) => setF({ ...f, [k]: v });
  async function create(e) {
    e.preventDefault();
    if (f.passphrase !== f.repeat) return setState({ error: 'Die beiden Backup-Passwörter sind verschieden.' });
    setState({ busy: true });
    onBusy?.(true);
    try {
      const blob = await api('/api/admin/backup/create', { method: 'POST', body: JSON.stringify({ passphrase: f.passphrase, password: f.password }), blob: true });
      saveBlob(blob, `gesundheitsportal-${new Date().toISOString().slice(0, 10)}.backup`);
      setF({ passphrase: '', repeat: '', password: '' });
      setState({ done: true });
      onDone?.();
    } catch (err) { setState({ error: err.message }); } finally { onBusy?.(false); }
  }
  return (
    <form onSubmit={create}>
      <p className="small">Eine verschlüsselte Datei mit allem: Werte, Befunde, Konten. Damit holst du das Portal auch auf einem anderen Gerät oder bei einem anderen Anbieter zurück.</p>
      <Secret label="Neues Passwort nur für das Backup, mindestens 12 Zeichen" minLength={12} auto="new-password" value={f.passphrase} onChange={set('passphrase')} />
      <Secret label="Backup-Passwort wiederholen" auto="new-password" value={f.repeat} onChange={set('repeat')} />
      <Secret label="Dein Passwort fürs Portal zur Bestätigung" auto="current-password" value={f.password} onChange={set('password')} />
      <p className="small"><b>Schreib das Backup-Passwort auf und bewahre es getrennt von der Datei auf.</b> Ohne dieses Passwort kann niemand das Backup öffnen, auch wir nicht.</p>
      {state.error && <div className="alert" role="alert">{state.error}</div>}
      <button className="btn primary" disabled={state.busy}><Download size={15} /> {state.busy ? 'Wird erstellt …' : 'Backup herunterladen'}</button>
      {state.done && <p role="status">Backup erstellt. Leg die Datei an einen sicheren Ort ausserhalb dieses Geräts, zum Beispiel auf einen USB-Stick.</p>}
    </form>
  );
}

export function BackupZurueck({ onBusy }) {
  const [f, setF] = useState({ passphrase: '', password: '' });
  const [state, setState] = useState({ busy: false, error: '', done: null });
  const file = useRef(null);
  async function restore(e) {
    e.preventDefault();
    const fd = new FormData();
    fd.append('password', f.password);
    fd.append('passphrase', f.passphrase);
    fd.append('file', file.current.files[0]);
    setState({ busy: true });
    onBusy?.(true);
    try {
      const r = await api('/api/admin/backup/restore', { method: 'POST', body: fd });
      setState({ busy: true, done: r });
      if (r.restarts) await waitAndReload();
    } catch (err) { setState({ error: err.message }); onBusy?.(false); }
  }
  return (
    <details>
      <summary>Backup zurückholen</summary>
      {state.done ? (
        <div role="status">
          <p>Das Backup vom {new Date(state.done.created).toLocaleString('de-CH', { dateStyle: 'medium', timeStyle: 'short' })} ist geprüft{state.done.lost ? `, ${state.done.lost} von ${state.done.scans} Befunddateien waren darin nicht lesbar` : ''}.</p>
          <p>{state.done.restarts ? 'Das Portal startet neu. Danach meldest du dich mit den Zugangsdaten aus dem Backup an.' : 'Bitte starte das Portal jetzt von Hand neu. Danach gelten die Zugangsdaten aus dem Backup.'}</p>
        </div>
      ) : (
        <form onSubmit={restore}>
          <p className="small"><b>Ersetzt alles, was jetzt im Portal steht</b>, auch Konten und Passwörter. Der bisherige Stand bleibt als Kopie auf dem Server liegen.</p>
          <label className="field"><span>Backup-Datei</span><input ref={file} type="file" accept=".backup" required /></label>
          <Secret label="Passwort des Backups" auto="off" value={f.passphrase} onChange={(v) => setF({ ...f, passphrase: v })} />
          <Secret label="Dein jetziges Passwort fürs Portal" auto="current-password" value={f.password} onChange={(v) => setF({ ...f, password: v })} />
          {state.error && <div className="alert" role="alert">{state.error}</div>}
          <button className="btn danger" disabled={state.busy}><Upload size={15} /> {state.busy ? 'Wird geprüft …' : 'Prüfen und ersetzen'}</button>
        </form>
      )}
    </details>
  );
}
