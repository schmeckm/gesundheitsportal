import React, { useEffect, useRef, useState } from 'react';
import { KeyRound, Trash2, UserPlus, Users, X } from 'lucide-react';
import { api, post } from './api.js';
import './accounts.css';

// ---- Konten verwalten (nur die Person, die das Portal eingerichtet hat) ----
export function Konten({ onClose }) {
  const ref = useRef(null);
  const [list, setList] = useState(null);
  const [name, setName] = useState('');
  const [fresh, setFresh] = useState(null); // { username, password } nach dem Anlegen oder Zurücksetzen
  const [ask, setAsk] = useState(null); // { what: 'reset' | 'delete', user }
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { ref.current.showModal(); api('/api/accounts').then(setList).catch((e) => setError(e.message)); }, []);

  async function run(call, done) {
    setBusy(true);
    setError('');
    setStatus('');
    try {
      const r = await call;
      setList(r.accounts);
      setFresh(r.password ? r : null);
      setAsk(null);
      done?.(r);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog ref={ref} className="dialog accounts" aria-labelledby="konten-titel" onClose={onClose}>
      <div className="accounts-head">
        <h3 id="konten-titel"><Users size={17} /> Konten</h3>
        <button className="icon-btn" aria-label="Schliessen" onClick={() => ref.current.close()}><X size={18} /></button>
      </div>
      <p className="small muted">Jedes Konto hat eine eigene, leere Akte. Niemand sieht im Portal die Daten eines anderen Kontos, auch du nicht. Wer Zugriff auf diesen Rechner und das Backup hat, kann die Datenbank aber lesen.</p>
      {error && <div className="alert" role="alert">{error}</div>}
      <div role="status">
        {status && <p className="small">{status}</p>}
        {fresh && (
          <div className="accounts-new">
            <p>Startpasswort für <b>{fresh.username}</b>, es wird nur jetzt angezeigt:</p>
            <code>{fresh.password}</code>
            <p className="small">Beim ersten Anmelden muss ein eigenes Passwort gesetzt werden.</p>
          </div>
        )}
      </div>

      <ul className="accounts-list">
        {list?.map((u) => (
          <li key={u.id}>
            <div className="accounts-row">
              <span><b>{u.username}</b>{u.owner && ' (du)'}{u.must_change && <span className="muted small"> · hat noch kein eigenes Passwort</span>}</span>
              {!u.owner && (
                <span className="accounts-actions">
                  <button className="btn" onClick={() => { setError(''); setAsk({ what: 'reset', user: u }); }} aria-label={`Passwort von ${u.username} zurücksetzen`}><KeyRound size={15} /> Zurücksetzen</button>
                  <button className="icon-btn" onClick={() => { setError(''); setAsk({ what: 'delete', user: u }); }} title="Löschen" aria-label={`Konto ${u.username} löschen`}><Trash2 size={16} /></button>
                </span>
              )}
            </div>
            {ask?.user.id === u.id && (
              <Bestaetigen
                key={ask.what}
                danger={ask.what === 'delete'}
                text={ask.what === 'delete'
                  ? `Konto «${u.username}» mit allen Befunden, Werten und Einträgen endgültig löschen? In älteren Backups bleiben die Daten, bis diese ablaufen.`
                  : `«${u.username}» bekommt ein neues Startpasswort und wird überall abgemeldet, Passkeys werden entfernt. Die Daten bleiben.`}
                label={ask.what === 'delete' ? 'Endgültig löschen' : 'Zurücksetzen'}
                busy={busy}
                onOk={(password) => run(post(`/api/accounts/${u.id}/${ask.what}`, { password }), (r) => {
                  if (ask.what === 'delete') setStatus(`Konto «${u.username}» gelöscht.${r.left ? ` ${r.left} Scans liessen sich nicht löschen, siehe Server-Log.` : ''}`);
                })}
                onCancel={() => setAsk(null)}
              />
            )}
          </li>
        ))}
      </ul>

      <form className="row" onSubmit={(e) => { e.preventDefault(); run(post('/api/accounts', { username: name }), () => setName('')); }}>
        <input className="input grow" aria-label="Benutzername für das neue Konto" placeholder="Benutzername" autoComplete="off" autoCapitalize="none" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} />
        <button className="btn primary" disabled={busy || !name.trim()}><UserPlus size={15} /> Konto anlegen</button>
      </form>
      <p className="small muted">Befunde lesen und Fragen an den Dr. Assistant laufen für alle Konten über deinen Anthropic-Schlüssel und kosten dein Guthaben. Telegram-Hinweise und der automatische Apple-Import gelten nur für dich.</p>
    </dialog>
  );
}

// Nachfrage mit dem eigenen Passwort
export function Bestaetigen({ text, label, danger, busy, onOk, onCancel }) {
  const [password, setPassword] = useState('');
  return (
    <form className="accounts-ask" onSubmit={(e) => { e.preventDefault(); onOk(password); }}>
      <p className="small">{text}</p>
      <label className="field"><span>Dein eigenes Passwort zur Bestätigung</span>
        <input className="input" type="password" autoComplete="current-password" autoFocus required value={password} onChange={(e) => setPassword(e.target.value)} /></label>
      <div className="row">
        <button className={`btn ${danger ? 'danger' : 'primary'}`} disabled={busy || !password}>{label}</button>
        <button className="btn" type="button" onClick={onCancel}>Abbrechen</button>
      </div>
    </form>
  );
}

// Nach dem ersten Anmelden mit einem Startpasswort
export function EigenesPasswort({ username, onDone, onLogout }) {
  const [f, setF] = useState({ current: '', next: '', repeat: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  async function save(e) {
    e.preventDefault();
    if (f.next !== f.repeat) return setError('Die beiden neuen Passwörter sind verschieden.');
    setBusy(true);
    setError('');
    try {
      await post('/api/password', { current: f.current, next: f.next });
      onDone();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <div className="login-wrap">
      <form className="card login-card" onSubmit={save}>
        <div className="login-icon"><KeyRound size={22} /></div>
        <h1>Eigenes Passwort setzen</h1>
        <p className="muted">Hallo {username}. Ersetze das Startpasswort durch ein eigenes, das nur du kennst.</p>
        <input type="text" autoComplete="username" value={username} readOnly hidden />
        <label className="field"><span>Startpasswort</span>
          <input className="input" type="password" autoComplete="current-password" value={f.current} onChange={set('current')} required /></label>
        <label className="field"><span>Neues Passwort, mindestens 10 Zeichen</span>
          <input className="input" type="password" autoComplete="new-password" minLength={10} value={f.next} onChange={set('next')} required /></label>
        <label className="field"><span>Neues Passwort wiederholen</span>
          <input className="input" type="password" autoComplete="new-password" value={f.repeat} onChange={set('repeat')} required /></label>
        {error && <div className="alert" role="alert">{error}</div>}
        <button className="btn primary" disabled={busy}>Speichern</button>
        <button className="btn" type="button" onClick={onLogout}>Abmelden</button>
      </form>
    </div>
  );
}
