import React, { useEffect, useRef, useState } from 'react';
import { KeyRound, ShieldCheck, Trash2, UserPlus, X } from 'lucide-react';
import { api, post } from './api.js';
import { usd } from './ai-costs.jsx';
import { ServerStatus } from './ServerStatus.jsx';
import './accounts.css';
import './family.css';

const when = (ms) => (ms ? new Date(ms).toLocaleString('de-CH', { dateStyle: 'medium', timeStyle: 'short' }) : null);

// ---- Verwaltung (nur Admins): Konten, letzte Anmeldung, KI-Kosten je Konto, Stand des Backups. Keine Inhalte aus Akten. ----
export function Verwaltung({ me, onCosts, onClose }) {
  const ref = useRef(null);
  const [data, setData] = useState(null);
  const list = data?.accounts;
  const [name, setName] = useState('');
  const [fresh, setFresh] = useState(null); // { username, password } nach dem Anlegen oder Zurücksetzen
  const [ask, setAsk] = useState(null); // { what: 'reset' | 'delete' | 'admin', user }
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { ref.current.showModal(); api('/api/admin').then(setData).catch((e) => setError(e.message)); }, []);

  async function run(call, done) {
    setBusy(true);
    setError('');
    setStatus('');
    try {
      const r = await call;
      setData((d) => ({ ...d, accounts: r.accounts }));
      setFresh(r.password ? r : null);
      setAsk(null);
      done?.(r);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  const costOf = (id) => data.costs.by.find((c) => c.id === id)?.cost || 0;
  // Zum Beispiel «heute Berichte 7 von 20, Fragen 3 von 50», ohne Aufrufe nichts
  const todayOf = (id) => {
    const t = data.costs.today[id];
    const of = (n) => (n == null ? '' : ` von ${n}`);
    return t ? ` · heute Berichte ${t.reports}${of(data.costs.daily.reports)}, Fragen ${t.questions}${of(data.costs.daily.questions)}` : '';
  };
  const rest = data ? data.costs.by.filter((c) => !list.some((u) => u.id === c.id)).reduce((n, c) => n + c.cost, 0) : 0;
  const texts = {
    delete: (u) => [`Konto «${u.username}» mit allen Befunden, Werten und Einträgen endgültig löschen? In älteren Backups bleiben die Daten, bis diese ablaufen.`, 'Endgültig löschen'],
    reset: (u) => [`«${u.username}» bekommt ein neues Startpasswort und wird überall abgemeldet, Passkeys werden entfernt. Die Daten bleiben.`, 'Zurücksetzen'],
    admin: (u) => (u.admin
      ? [`«${u.username}» kann danach keine Konten mehr verwalten.`, 'Admin-Rechte entziehen']
      : [`«${u.username}» kann dann Konten anlegen, löschen und Passwörter zurücksetzen, auch deines. Akten sieht die Person dadurch nicht. Mit einem zurückgesetzten Passwort könnte sie sich aber in dem Konto anmelden, das würdest du bemerken, weil deines nicht mehr gilt. Wähle nur jemanden, dem du vertraust.`, 'Zum Admin machen']),
  };

  return (
    <dialog ref={ref} className="dialog accounts admin" aria-labelledby="konten-titel" onClose={onClose}>
      <div className="accounts-head">
        <h3 id="konten-titel"><ShieldCheck size={17} /> Verwaltung</h3>
        <button className="icon-btn" aria-label="Schliessen" onClick={() => ref.current.close()}><X size={18} /></button>
      </div>
      <p className="small muted">Jedes Konto hat eine eigene Akte. Hier stehen keine Inhalte daraus, und auch als Admin siehst du fremde Akten nur, wenn die Person es unter «Familie» erlaubt. Wer Zugriff auf diesen Rechner und das Backup hat, kann die Datenbank aber lesen.</p>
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

      {data && (
        <div className="admin-state">
          <div>
            <p><b>Backup</b></p>
            <p className="small">{data.backup.last ? `Zuletzt am ${when(data.backup.last)}` : 'Noch kein Backup.'}</p>
            {data.backup.verified && <p className="small">Zuletzt geprüft am {when(data.backup.verified)}</p>}
            <p className={`small${data.backup.problem ? ' problem' : ''}`}>{data.backup.problem || 'In Ordnung'}</p>
          </div>
          <div>
            <p><b>KI-Kosten diesen Monat</b></p>
            <p className="small">{usd(data.costs.spent)} geschätzt{data.costs.limit != null && `, Grenze ${usd(data.costs.limit)}`}{rest > 0 && `, davon ${usd(rest)} ohne Zuordnung`}</p>
            <button className="link-btn" onClick={onCosts}>Einzelheiten und Limits</button>
          </div>
        </div>
      )}

      {data?.operations && <ServerStatus info={data.operations} busy={busy} onRefresh={async () => {
        const next = await api('/api/admin');
        setData(d => ({ ...d, operations: next.operations, backup: next.backup }));
      }} />}

      <h4>Konten</h4>
      <ul className="accounts-list">
        {list?.map((u) => (
          <li key={u.id}>
            <div className="accounts-row">
              <span>
                <b>{u.username}</b>{u.id === me.account && ' (du)'}{u.admin && <span className="muted small"> · Admin</span>}<br />
                <span className="muted small">{u.last_login_at ? `Letzte Anmeldung ${when(u.last_login_at)}` : 'Letzte Anmeldung nicht bekannt'} · KI {usd(costOf(u.id))}{todayOf(u.id)}{u.must_change && ' · hat noch kein eigenes Passwort'}</span>
              </span>
              {u.id !== me.account && (
                <span className="accounts-actions">
                  {me.owner && <button className="btn" onClick={() => { setError(''); setAsk({ what: 'admin', user: u }); }} aria-label={u.admin ? `${u.username} die Admin-Rechte entziehen` : `${u.username} zum Admin machen`}>{u.admin ? 'Kein Admin mehr' : 'Zum Admin'}</button>}
                  <button className="btn" onClick={() => { setError(''); setAsk({ what: 'reset', user: u }); }} aria-label={`Passwort von ${u.username} zurücksetzen`}><KeyRound size={15} /> Zurücksetzen</button>
                  {!u.owner && (me.owner || !u.admin) && <button className="icon-btn" onClick={() => { setError(''); setAsk({ what: 'delete', user: u }); }} title="Löschen" aria-label={`Konto ${u.username} löschen`}><Trash2 size={16} /></button>}
                </span>
              )}
            </div>
            {ask?.user.id === u.id && (
              <Bestaetigen
                key={ask.what}
                danger={ask.what === 'delete'}
                text={texts[ask.what](u)[0]}
                label={texts[ask.what](u)[1]}
                busy={busy}
                onOk={(password) => run(post(`/api/accounts/${u.id}/${ask.what}`, { password, ...(ask.what === 'admin' && { admin: !u.admin }) }), (r) => {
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
      <p className="small muted">Befunde lesen und Fragen an Akte fragen laufen für alle Konten über dieselben KI-Schlüssel und dasselbe Guthaben. Telegram-Hinweise und der automatische Apple-Import gelten nur für das erste Konto.</p>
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
