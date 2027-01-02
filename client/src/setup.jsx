import React, { useEffect, useState } from 'react';
import { api, post, put } from './api.js';

const SEXES = ['weiblich', 'männlich', 'divers'];
const BLOOD = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', '0+', '0-'];

export function Einrichtung({ onDone, onLogout }) {
  const [step, setStep] = useState(1);
  const [profile, setProfile] = useState({ height_cm: '', birth_date: '', sex: '', blood_type: '' });
  const [personal, setPersonal] = useState('');
  const [family, setFamily] = useState('');
  const [created, setCreated] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  function copyPassword(pw) {
    navigator.clipboard?.writeText(pw).then(() => setCopied(true)).catch(() => setCopied(false));
  }

  useEffect(() => {
    api('/api/setup').then((s) => { if (!s.pending) onDone(); else setProfile((p) => ({ ...p, ...s.profile })); }).catch((e) => setError(e.message));
  }, [onDone]);

  const set = (k) => (e) => setProfile({ ...profile, [k]: e.target.value });

  async function saveProfile(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const body = Object.fromEntries(Object.entries(profile).filter(([, v]) => v));
      if (Object.keys(body).length) await put('/api/profile', body);
      setStep(2);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function addPersonal(e) {
    e.preventDefault();
    if (!personal.trim()) return setStep(3);
    setBusy(true);
    setError('');
    try {
      const made = await post('/api/accounts', { username: personal.trim() });
      setCreated(made);
      setStep(3);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function addFamily(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      if (family.trim()) await post('/api/family/records', { name: family.trim() });
      await post('/api/setup/complete', {});
      onDone();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <div className="login-wrap">
      <div className="card login-card">
        <h1>Portal einrichten</h1>
        <p className="muted">Drei kurze Angaben, jede ist freiwillig: mit «Später» geht es weiter, und alles lässt sich im Menü nachtragen. Ohne KI-Schlüssel speichert das Portal Befunde, liest sie aber nicht aus. Den Schlüssel trägst du im Benutzermenü unter Einstellungen ein.</p>
        {step === 1 && (
          <form onSubmit={saveProfile}>
            <p>Dein Gesundheitsprofil. Diese Angaben bleiben im Portal und gehen nicht an die KI.</p>
            <label className="field"><span>Grösse in cm</span><input className="input" inputMode="decimal" value={profile.height_cm || ''} onChange={set('height_cm')} /></label>
            <label className="field"><span>Geburtsdatum</span><input className="input" type="date" value={profile.birth_date || ''} onChange={set('birth_date')} /></label>
            <label className="field"><span>Geschlecht</span>
              <select className="input" value={profile.sex || ''} onChange={set('sex')}><option value="">keine Angabe</option>{SEXES.map((s) => <option key={s}>{s}</option>)}</select></label>
            <label className="field"><span>Blutgruppe</span>
              <select className="input" value={profile.blood_type || ''} onChange={set('blood_type')}><option value="">keine Angabe</option>{BLOOD.map((b) => <option key={b}>{b}</option>)}</select></label>
            {error && <div className="alert" role="alert">{error}</div>}
            <button className="btn primary" disabled={busy}>Weiter</button>
            <button className="btn" type="button" onClick={() => setStep(2)}>Später</button>
          </form>
        )}
        {step === 2 && (
          <form onSubmit={addPersonal}>
            <p>Optional ein eigenes Alltagskonto. Das erste Konto bleibt die Verwaltung.</p>
            <label className="field"><span>Benutzername für das Alltagskonto</span><input className="input" value={personal} onChange={(e) => setPersonal(e.target.value)} /></label>
            {error && <div className="alert" role="alert">{error}</div>}
            <button className={personal.trim() ? 'btn primary' : 'btn'} disabled={busy}>{personal.trim() ? 'Konto anlegen' : 'Später'}</button>
          </form>
        )}
        {step === 3 && (
          <form onSubmit={addFamily}>
            {created && (
              <div className="consent" role="status">
                <p>Alltagskonto <b>{created.username}</b> angelegt.</p>
                <p>Startpasswort: <code>{created.password}</code></p>
                <div className="row">
                  <button type="button" className="btn" onClick={() => copyPassword(created.password)}>{copied ? 'Kopiert' : 'Kopieren'}</button>
                </div>
                <p className="small muted">Bitte notieren. Es muss beim ersten Anmelden geändert werden.</p>
              </div>
            )}
            <p>Optional eine weitere Person, zum Beispiel ein Kind. Die Akte hat kein eigenes Konto und wird von dir geführt. Ohne Eingabe einfach abschliessen.</p>
            <label className="field"><span>Name</span><input className="input" value={family} onChange={(e) => setFamily(e.target.value)} /></label>
            {error && <div className="alert" role="alert">{error}</div>}
            <button className="btn primary" disabled={busy}>Einrichtung abschliessen</button>
          </form>
        )}
        <button className="btn" type="button" onClick={onLogout}>Abmelden</button>
      </div>
    </div>
  );
}
