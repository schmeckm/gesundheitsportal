import React, { useEffect, useRef, useState } from 'react';
import { HeartHandshake, Pencil, Plus, Trash2, UserPlus, X } from 'lucide-react';
import { api, post } from './api.js';
import { Bestaetigen } from './accounts.jsx';
import './accounts.css';
import './family.css';

// Andere Tabs erfahren davon und laden nicht versehentlich in der alten Akte weiter (App.jsx)
export const SWITCHED = 'offene-akte';

// Nach dem Wechsel die ganze Seite neu laden: So bleibt nichts aus der vorherigen Akte stehen
export async function openRecord(person, care = false) {
  await post(care ? '/api/care-access/open' : '/api/family/open', { person });
  try { localStorage.setItem(SWITCHED, `${person}-${Date.now()}`); } catch {}
  window.location.reload();
}

// ---- Oben zwischen den Akten wechseln, sobald es mehr als eine gibt ----
export function AkteWechseln({ me }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const other = me.person !== me.account;
  if (me.records.length < 2) return null;
  const change = async (e) => {
    setBusy(true);
    setError('');
    const id = Number(e.target.value);
    const rec = me.records.find((r) => r.id === id);
    try { await openRecord(id, !!rec?.care); } catch (err) { setError(err.message); setBusy(false); }
  };
  return (
    <div className="record-switch">
      <select aria-label="Akte wechseln" className={other ? 'other' : undefined} disabled={busy} value={me.person} onChange={change}>
        {me.records.map((r) => <option key={r.id} value={r.id}>{r.own ? 'Meine Akte' : r.name}</option>)}
      </select>
      {error && <span className="small" role="alert">{error}</span>}
    </div>
  );
}

// Deutlicher Hinweis in einer fremden Akte
export function AkteHinweis({ me }) {
  const [error, setError] = useState('');
  if (me.person === me.account) return null;
  const { name } = me.records.find((r) => r.id === me.person);
  return (
    <div className="record-note">
      <p>Offen ist die Akte von <b>{name}</b>. Alles, was du hier einträgst oder änderst, gehört zu {name}.{error && ` ${error}`}</p>
      <button className="btn" onClick={() => openRecord(me.account).catch((e) => setError(e.message))}>Zu meiner Akte</button>
    </div>
  );
}

// ---- Familie: Akten mitführen, und wer die eigene Akte mitführen darf ----
export function Familie({ me, onChange, onClose }) {
  const ref = useRef(null);
  const [data, setData] = useState(null);
  const [f, setF] = useState({ record: '', request: '', allow: '' });
  const [ask, setAsk] = useState(null); // { id, text, label, danger, path, body, done }
  const [name, setName] = useState(null); // { id, text } beim Umbenennen oder Mitführen-Lassen
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { ref.current.showModal(); api('/api/family').then(setData).catch((e) => setError(e.message)); }, []);

  async function run(path, body, done) {
    setBusy(true);
    setError('');
    setStatus('');
    try {
      const r = await post(`/api/family/${path}`, body);
      setData(r);
      setAsk(null);
      setName(null);
      setStatus(done + (r.left ? ` ${r.left} Scans liessen sich nicht löschen, siehe Server-Log.` : ''));
      onChange();
      return true;
    } catch (e) {
      setError(e.message);
      return false;
    } finally {
      setBusy(false);
    }
  }
  const start = (next) => { setError(''); setStatus(''); setName(null); setAsk(next); };
  const begin = (next) => { setError(''); setStatus(''); setAsk(null); setName(next); };
  const field = (key) => ({ value: f[key], onChange: (e) => setF({ ...f, [key]: e.target.value }), className: 'input grow', autoComplete: 'off', maxLength: 40 });
  const question = (id) => ask?.id === id && (
    <Bestaetigen key={ask.path} text={ask.text} label={ask.label} danger={ask.danger} busy={busy} onOk={(password) => run(ask.path, { ...ask.body, password }, ask.done)} onCancel={() => setAsk(null)} />
  );
  const allow = (id, username) => start({
    id, label: 'Erlauben', path: 'allow', body: { username }, done: `${username} führt deine Akte jetzt mit.`,
    text: `«${username}» kann dann deine ganze Akte sehen und ändern: Befunde, Werte, Medikamente und Notizen, auch löschen und an Praxen senden. Dein Passwort und dein Gmail-Postfach bleiben privat. Du kannst es jederzeit beenden.`,
  });

  const requests = data?.carers.filter((c) => c.pending) || [];
  const carers = data?.carers.filter((c) => !c.pending) || [];

  return (
    <dialog ref={ref} className="dialog accounts" aria-labelledby="familie-titel" onClose={onClose}>
      <div className="accounts-head">
        <h3 id="familie-titel"><HeartHandshake size={17} /> Familie</h3>
        <button className="icon-btn" aria-label="Schliessen" onClick={() => ref.current.close()}><X size={18} /></button>
      </div>
      {error && <div className="alert" role="alert">{error}</div>}
      <p className="small" role="status">{status}</p>

      {requests.map((c) => (
        <div key={c.id} className="accounts-new">
          <p><b>{c.name}</b> möchte deine Akte mitführen.</p>
          <div className="row family-answer">
            <button className="btn primary" onClick={() => allow(`r${c.id}`, c.name)}>Erlauben …</button>
            <button className="btn" disabled={busy} onClick={() => run(`carers/${c.id}/end`, {}, 'Anfrage abgelehnt.')}>Ablehnen</button>
          </div>
          {question(`r${c.id}`)}
        </div>
      ))}

      <h4>Akten, die du mitführst</h4>
      {data && !data.carried.length && <p className="muted small">Noch keine.</p>}
      {!!data?.carried.length && (
        <ul className="accounts-list">
          {data.carried.map((r) => (
            <li key={r.id}>
              <div className="accounts-row">
                <span><b>{r.name}</b>{' '}<span className="muted small">{r.care ? '· Pflegezugang' : r.pending ? '· angefragt, noch nicht erlaubt' : r.login ? '· eigenes Konto' : '· ohne eigenes Konto'}</span></span>
                <span className="accounts-actions">
                  {!r.pending && r.id !== me.person && <button className="btn" onClick={() => openRecord(r.id).catch((e) => setError(e.message))} aria-label={`Akte von ${r.name} öffnen`}>Öffnen</button>}
                  {!r.login && <button className="icon-btn" title="Umbenennen" aria-label={`${r.name} umbenennen`} onClick={() => begin({ id: r.id, what: 'rename', text: r.name })}><Pencil size={16} /></button>}
                  {!r.login && !r.others.length && <button className="icon-btn" title="Löschen" aria-label={`Akte von ${r.name} löschen`} onClick={() => start({ id: r.id, danger: true, label: 'Endgültig löschen', path: `records/${r.id}/delete`, done: `Akte von ${r.name} gelöscht.`, text: `Die Akte von «${r.name}» mit allen Befunden, Werten und Einträgen endgültig löschen? In älteren Backups bleiben die Daten, bis diese ablaufen.` })}><Trash2 size={16} /></button>}
                  {(r.login || r.others.length > 0) && <button className="btn" disabled={busy} onClick={() => run(`records/${r.id}/leave`, {}, r.pending ? 'Anfrage zurückgezogen.' : `Du führst die Akte von ${r.name} nicht mehr mit.`)}>{r.pending ? 'Zurückziehen' : 'Nicht mehr mitführen'}</button>}
                </span>
              </div>
              {!r.login && (
                <div className="family-others small">
                  {r.others.map((c) => (
                    <span key={c.id}>{c.name} führt auch mit <button className="link-btn" onClick={() => start({ id: r.id, label: 'Beenden', path: `records/${r.id}/unshare`, body: { carer: c.id }, done: `${c.name} führt die Akte von ${r.name} nicht mehr mit.`, text: `«${c.name}» sieht die Akte von ${r.name} danach nicht mehr.` })} aria-label={`${c.name} führt die Akte von ${r.name} nicht mehr mit`}>beenden</button></span>
                  ))}
                  <button className="link-btn" onClick={() => begin({ id: r.id, what: 'share', text: '' })}>Jemanden mitführen lassen</button>
                </div>
              )}
              {name?.id === r.id && (
                <form className="row" onSubmit={(e) => {
                  e.preventDefault();
                  if (name.what === 'rename') run(`records/${r.id}/rename`, { name: name.text }, 'Name geändert.');
                  else start({ id: r.id, label: 'Mitführen lassen', path: `records/${r.id}/share`, body: { username: name.text }, done: `${name.text} führt die Akte von ${r.name} jetzt auch mit.`, text: `«${name.text}» kann dann die ganze Akte von ${r.name} sehen und ändern.` });
                }}>
                  <input className="input grow" autoFocus autoComplete="off" autoCapitalize={name.what === 'rename' ? undefined : 'none'} maxLength={40} aria-label={name.what === 'rename' ? 'Neuer Name' : 'Benutzername der Person'} placeholder={name.what === 'rename' ? 'Name' : 'Benutzername'} value={name.text} onChange={(e) => setName({ ...name, text: e.target.value })} />
                  <button className="btn primary" disabled={busy || !name.text.trim()}>{name.what === 'rename' ? 'Speichern' : 'Weiter'}</button>
                  <button className="btn" type="button" onClick={() => setName(null)}>Abbrechen</button>
                </form>
              )}
              {question(r.id)}
            </li>
          ))}
        </ul>
      )}

      <form className="family-form" onSubmit={async (e) => { e.preventDefault(); if (await run('records', { name: f.record }, `Akte für ${f.record.trim()} angelegt. Oben kannst du jetzt dorthin wechseln.`)) setF({ ...f, record: '' }); }}>
        <p className="small">Für ein Kind oder jemanden ohne eigenes Konto:</p>
        <div className="row"><input {...field('record')} aria-label="Name für die neue Akte" placeholder="Name" /><button className="btn primary" disabled={busy || !f.record.trim()}><Plus size={15} /> Akte anlegen</button></div>
      </form>
      <form className="family-form" onSubmit={async (e) => { e.preventDefault(); if (await run('request', { username: f.request }, 'Anfrage gespeichert. Die Person sieht sie beim nächsten Anmelden unter «Familie» und muss zustimmen.')) setF({ ...f, request: '' }); }}>
        <p className="small">Für jemanden mit eigenem Konto. Die Person muss zuerst zustimmen:</p>
        <div className="row"><input {...field('request')} autoCapitalize="none" aria-label="Benutzername für die Anfrage" placeholder="Benutzername" /><button className="btn" disabled={busy || !f.request.trim()}><UserPlus size={15} /> Anfragen</button></div>
      </form>

      <h4>Wer deine Akte mitführt</h4>
      {data && !carers.length && <p className="muted small">Niemand. Deine Akte siehst nur du.</p>}
      {carers.length > 0 && (
        <ul className="accounts-list">
          {carers.map((c) => (
            <li key={c.id} className="accounts-row"><b>{c.name}</b><button className="btn danger" disabled={busy} onClick={() => run(`carers/${c.id}/end`, {}, `${c.name} sieht deine Akte nicht mehr.`)} aria-label={`${c.name} führt meine Akte nicht mehr mit`}>Beenden</button></li>
          ))}
        </ul>
      )}
      <form className="family-form" onSubmit={(e) => { e.preventDefault(); allow('neu', f.allow.trim()); }}>
        <div className="row"><input {...field('allow')} autoCapitalize="none" aria-label="Benutzername, der deine Akte mitführen darf" placeholder="Benutzername" /><button className="btn" disabled={busy || !f.allow.trim()}>Mitführen erlauben …</button></div>
      </form>
      {question('neu')}
      <Pflegezugang />
      <p className="small muted">Änderungen durch andere stehen mit ihrem Namen in der Akte unter «Änderungen».</p>
    </dialog>
  );
}

function Pflegezugang() {
  const [data, setData] = useState(null);
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const load = () => api('/api/care-access').then(setData).catch((e) => setError(e.message));
  useEffect(() => { load(); }, []);
  async function allow(e) {
    e.preventDefault();
    setError('');
    try {
      setData(await post('/api/care-access/allow', { username: name, password }));
      setName('');
      setPassword('');
    } catch (err) { setError(err.message); }
  }
  return (
    <>
      <h4>Pflegezugang</h4>
      <p className="small muted">Die Pflege sieht nur den Tagesplan, Allergien, Notfallkontakte, Gabe und Besuch. Labor, Chat und Einstellungen bleiben zu. Angehörige nutzen weiter «Mitführen».</p>
      {error && <div className="alert" role="alert">{error}</div>}
      {data?.given.map((c) => (
        <p key={c.id} className="accounts-row"><b>{c.name}</b><button className="btn" onClick={() => post('/api/care-access/end', { id: c.id }).then(setData).catch((e) => setError(e.message))}>Beenden</button></p>
      ))}
      {data?.received.map((r) => (
        <p key={r.id}><button className="btn" onClick={() => openRecord(r.id, true)}>Pflegeakte von {r.name} öffnen</button></p>
      ))}
      <form className="family-form" onSubmit={allow}>
        <div className="row"><input className="input grow" autoCapitalize="none" aria-label="Benutzername für den Pflegezugang" placeholder="Benutzername" value={name} onChange={(e) => setName(e.target.value)} /></div>
        <div className="row"><input className="input grow" type="password" autoComplete="current-password" aria-label="Dein Passwort für den Pflegezugang" placeholder="Dein Passwort" value={password} onChange={(e) => setPassword(e.target.value)} /></div>
        <button className="btn" disabled={!name.trim() || !password}>Pflegezugang erlauben</button>
      </form>
    </>
  );
}
