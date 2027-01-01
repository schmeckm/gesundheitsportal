import React, { useEffect, useState } from 'react';
import { api, post, put } from './api.js';
import { AppleVerbinden } from './connect.jsx';
import { BackupErstellen } from './system.jsx';
import { PasskeyNeu, supported } from './passkeys.jsx';
import './accounts.css';
import './system.css';

const SEXES = ['weiblich', 'männlich', 'divers'];
const BLOOD = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', '0+', '0-'];
const TITLES = ['Willkommen', 'Dein Benutzerkonto', 'Sicherheit', 'Dein Gesundheitsprofil', 'Apple Health verbinden', 'Erste Datenübertragung', 'Datensicherung', 'Einrichtung abschliessen'];

// Einrichtung nach dem ersten Anmelden. Passwort und Nutzungshinweis sind da schon erledigt. Der Server merkt sich den Schritt.
export function Einrichtung({ onDone, onLogout }) {
  const [step, setStep] = useState(null);
  const [info, setInfo] = useState(null);
  const [error, setError] = useState('');
  const [locked, setLocked] = useState(false);
  useEffect(() => {
    api('/api/setup').then((s) => { if (!s.pending) onDone(); else { setInfo(s); setStep(s.step); } }).catch((e) => setError(e.message));
  }, []);
  useEffect(() => { window.scrollTo(0, 0); }, [step]);

  async function go(to) {
    setError('');
    try { await post('/api/setup/step', { step: to }); setStep(to); } catch (e) { setError(e.message); }
  }
  async function finish() {
    try { await post('/api/setup/complete', {}); onDone(); } catch (e) { setError(e.message); }
  }
  const next = () => go(step + 1);
  const Step = [Willkommen, Konto, Sicherheit, Profil, Apple, Uebertragung, Sicherung, Abschluss][step - 1];
  return (
    <div className="login-wrap">
      <div className="card login-card setup-card">
        {step && (
          <>
            <div className="setup-progress" role="progressbar" aria-label="Fortschritt der Einrichtung" aria-valuemin={1} aria-valuemax={8} aria-valuenow={step}>{TITLES.map((t, i) => <span key={t} className={i < step ? 'done' : ''} />)}</div>
            <p className="muted small">Schritt {step} von 8</p>
            <h1>{TITLES[step - 1]}</h1>
            <Step info={info} setInfo={setInfo} next={next} finish={finish} setLocked={setLocked} />
          </>
        )}
        {error && <div className="alert" role="alert">{error}</div>}
        <div className="setup-nav">
          {step > 1 && <button className="btn" type="button" disabled={locked} onClick={() => go(step - 1)}>Zurück</button>}
          <button className="btn" type="button" disabled={locked} onClick={onLogout}>Später weitermachen</button>
        </div>
      </div>
    </div>
  );
}

function Form({ children, onSave, label = 'Weiter', skip }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try { await onSave(); } catch (err) { setError(err.message); } finally { setBusy(false); }
  }
  return (
    <form onSubmit={submit}>
      {children}
      {error && <div className="alert" role="alert">{error}</div>}
      <div className="setup-nav"><button className="btn primary" disabled={busy}>{label}</button>{skip && <button className="btn" type="button" onClick={skip}>Überspringen</button>}</div>
    </form>
  );
}

function Willkommen({ next }) {
  return (
    <Form onSave={next} label="Los geht’s">
      <p>Dieses Portal gehört dir. Deine Gesundheitsdaten liegen nur hier und nicht beim Hersteller.</p>
      <p>In wenigen Minuten ist alles bereit: dein Konto, dein Profil, die Verbindung zu Apple Health und dein erstes Backup.</p>
      <p className="muted">Apple Health, Passkey und Profil sind freiwillig. Du kannst jederzeit unterbrechen und später hier weitermachen.</p>
    </Form>
  );
}

function Konto({ info, setInfo, next }) {
  const [name, setName] = useState(info.username);
  return (
    <Form onSave={async () => {
      if (name.trim() !== info.username) setInfo({ ...info, ...(await post('/api/setup/username', { username: name })) });
      await next();
    }}>
      <p>Mit diesem Namen meldest du dich an. Dein eigenes Passwort hast du schon gesetzt.</p>
      <label className="field"><span>Benutzername, 2 bis 40 Zeichen ohne Leerzeichen</span><input className="input" autoComplete="username" autoCapitalize="none" minLength={2} maxLength={40} required value={name} onChange={(e) => setName(e.target.value)} /></label>
      <p className="muted small">Weitere Konten legst nur du an. Niemand kann sich selbst registrieren.</p>
    </Form>
  );
}

function Sicherheit({ info, next }) {
  const [done, setDone] = useState(false);
  return (
    <>
      <p>Mit einem Passkey meldest du dich per Gesicht, Fingerabdruck oder Geräte-PIN an. Das ist bequemer und schützt vor gestohlenen Passwörtern.</p>
      {done ? <p role="status"><b>Passkey eingerichtet.</b></p> : supported() ? <PasskeyNeu username={info.username} onDone={() => setDone(true)} /> : <p className="muted">Passkeys gehen erst, wenn das Portal über https geöffnet ist. Du findest sie später im Benutzermenü.</p>}
      <Form onSave={next} label={done ? 'Weiter' : 'Ohne Passkey weiter'} />
    </>
  );
}

function Profil({ info, setInfo, next }) {
  const [p, setP] = useState({ height_cm: '', birth_date: '', sex: '', blood_type: '', ...info.profile });
  const set = (k) => (e) => setP({ ...p, [k]: e.target.value });
  return (
    <Form skip={next} onSave={async () => {
      const body = Object.fromEntries(['height_cm', 'birth_date', 'sex', 'blood_type'].filter((k) => p[k]).map((k) => [k, p[k]]));
      if (Object.keys(body).length) await put('/api/profile', body);
      setInfo({ ...info, profile: { ...info.profile, ...body } });
      await next();
    }}>
      <p>Diese Angaben bleiben im Portal und gehen nicht an die KI. Alles ist freiwillig.</p>
      <label className="field"><span>Grösse in cm</span><input className="input" inputMode="decimal" value={p.height_cm} onChange={set('height_cm')} /></label>
      <label className="field"><span>Geburtsdatum</span><input className="input" type="date" value={p.birth_date} onChange={set('birth_date')} /></label>
      <label className="field"><span>Geschlecht</span>
        <select className="input" value={p.sex} onChange={set('sex')}><option value="">keine Angabe</option>{SEXES.map((s) => <option key={s}>{s}</option>)}</select></label>
      <label className="field"><span>Blutgruppe</span>
        <select className="input" value={p.blood_type} onChange={set('blood_type')}><option value="">keine Angabe</option>{BLOOD.map((b) => <option key={b}>{b}</option>)}</select></label>
    </Form>
  );
}

function Apple({ next }) {
  const [connected, setConnected] = useState(false);
  return (
    <>
      <p>So kommen Schritte, Schlaf, Puls, Gewicht, Blutdruck und mehr von selbst ins Portal. Am einfachsten geht das, wenn du diese Seite auf dem iPhone öffnest.</p>
      <AppleVerbinden guided onConnected={() => setConnected(true)} />
      <Form onSave={next} label={connected ? 'Weiter' : 'Ohne Apple Health weiter'} />
    </>
  );
}

function Uebertragung({ next }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const load = () => api('/api/import/devices').then((d) => { setData(d); setError(''); }).catch((e) => setError(e.message));
  useEffect(() => { load(); }, []);
  const last = data?.runs[0];
  return (
    <>
      {data && !data.devices.length && <p>Du hast kein Gerät verbunden. Das geht jederzeit im Benutzermenü unter «Apple Health verbinden».</p>}
      {data?.devices.length > 0 && !last && <p>Starte in Health Auto Export die Übertragung mit «Manual Export» und tippe danach hier auf «Prüfen».</p>}
      {last?.ok && <p role="status"><b>Das hat geklappt.</b> {data.values.toLocaleString('de-CH')} Tageswerte sind im Portal.</p>}
      {last && !last.ok && <div className="alert" role="alert">Die letzte Sendung wurde abgelehnt: {last.error}</div>}
      {error && <div className="alert" role="alert">{error}</div>}
      {data?.devices.length > 0 && <button className="btn" type="button" onClick={load}>Prüfen</button>}
      <Form onSave={next} label={last?.ok ? 'Weiter' : 'Später übertragen'} />
    </>
  );
}

function Sicherung({ next, setLocked }) {
  const [done, setDone] = useState(false);
  return (
    <>
      <p>Geht das Gerät oder der Anbieter verloren, hilft nur ein Backup. Lade jetzt das erste herunter. Das Portal erinnert dich jeden Monat.</p>
      <BackupErstellen onDone={() => setDone(true)} onBusy={setLocked} />
      <Form onSave={next} label={done ? 'Weiter' : 'Später erledigen'} />
    </>
  );
}

function Abschluss({ finish }) {
  const [personal, setPersonal] = useState('');
  const [family, setFamily] = useState('');
  const [made, setMade] = useState(null);
  return (
    <>
      {made && <div className="accounts-ask" role="status"><p>Konto <b>{made.username}</b> angelegt. Startpasswort, nur jetzt sichtbar: <b>{made.password}</b></p><p className="small">Beim ersten Anmelden muss ein eigenes gesetzt werden.</p></div>}
      <Form label="Portal öffnen" onSave={async () => {
        if (family.trim()) { await post('/api/family/records', { name: family.trim() }); setFamily(''); }
        if (personal.trim()) { setMade(await post('/api/accounts', { username: personal.trim() })); setPersonal(''); return; } // das Startpasswort muss man erst lesen können
        await finish();
      }}>
        <p>Alles bereit. Tipp: Lege das Portal auf den Startbildschirm. In Safari «Teilen» und dann «Zum Home-Bildschirm», in Chrome im Menü «App installieren».</p>
        <details>
          <summary>Weitere Personen anlegen (freiwillig)</summary>
          <label className="field"><span>Eigenes Konto für eine weitere Person, Benutzername</span><input className="input" autoCapitalize="none" value={personal} onChange={(e) => setPersonal(e.target.value)} /></label>
          <label className="field"><span>Akte ohne Konto, zum Beispiel für ein Kind, Name</span><input className="input" value={family} onChange={(e) => setFamily(e.target.value)} /></label>
        </details>
      </Form>
    </>
  );
}
