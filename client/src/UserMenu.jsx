import React, { useEffect, useRef, useState } from 'react';
import { Activity, Calculator, ChevronDown, Coins, Sparkles, Fingerprint, HeartHandshake, Info, KeyRound, LogOut, Mail, ScrollText, Settings, Shield, ShieldCheck, TriangleAlert, User, UserRound, Watch } from 'lucide-react';
import { api, post } from './api.js';
import { Verwaltung } from './accounts.jsx';
import { Familie } from './family.jsx';
import { budgetState } from './ai-budget.js';
import { KiKosten, KiVerbrauch } from './ai-costs.jsx';
import { Einstellungen } from './settings.jsx';
import { Passkeys } from './passkeys.jsx';
import { MenuBild, Profil } from './profile.jsx';
import { Version } from './version.jsx';
import { Sheet } from './add.jsx';
import { Formeln } from './formula.jsx';
import { Datenschutz, Nutzungshinweis } from './privacy.jsx';
import { AppleVerbindung } from './apple-connect.jsx';
import { SystemSeite } from './system.jsx';
import { KontoDaten } from './account.jsx';

// Benutzermenü oben rechts: Profil, Familie, Apple Health, Systemzustand, Passwort ändern, Wiederherstellungs-E-Mail, Version, Passkeys, Verwaltung, KI-Kosten oder KI-Verbrauch, Einstellungen, Formeln, Datenschutz, Nutzungshinweis, Abmelden
export default function UserMenu({ me, onFamily, onLogout, onProfile, onPair }) {
  const { username, admin, requests } = me;
  const own = me.person === me.account; // in einer anderen Akte zeigt «Profil» deren Angaben, der Knopf bleibt dein Konto
  const [open, setOpen] = useState(false);
  const [profile, setProfile] = useState(false);
  const [pwOpen, setPwOpen] = useState(false);
  const [mailOpen, setMailOpen] = useState(false);
  const [kontoOpen, setKontoOpen] = useState(false);
  const [family, setFamily] = useState(false);
  const [accounts, setAccounts] = useState(false);
  const [costs, setCosts] = useState(false);
  const [ki, setKi] = useState(false); // KI-Untermenü im Benutzermenü
  const [sicherheit, setSicherheit] = useState(false); // Untermenü Sicherheit
  const [infoOpen, setInfoOpen] = useState(false); // Untermenü Info
  const [budget, setBudget] = useState(''); // 'near' ab 80 Prozent der Monatsgrenze, 'full' wenn erreicht
  const [settings, setSettings] = useState(false);
  const [formulas, setFormulas] = useState(false);
  const [privacy, setPrivacy] = useState(false);
  const [notice, setNotice] = useState(false);
  const [passkeys, setPasskeys] = useState(false);
  const [version, setVersion] = useState(false);
  const [page, setPage] = useState(''); // 'apple' | 'system'
  const [info, setInfo] = useState(null);
  const wrap = useRef(null);
  const trigger = useRef(null);

  // Beim Laden, beim Öffnen des Menüs und nach dem Schliessen der KI-Kosten
  useEffect(() => { if (admin) api('/api/ai-costs').then((d) => setBudget(budgetState(d))).catch(() => {}); }, [admin, open, costs]);
  useEffect(() => { api('/api/version').then(setInfo).catch(() => {}); }, []);
  useEffect(() => {
    if (!open) return undefined;
    const outside = (e) => { if (!wrap.current?.contains(e.target)) setOpen(false); };
    const escape = (e) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      trigger.current?.focus();
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  function closePassword() {
    setPwOpen(false);
    trigger.current?.focus();
  }

  return (
    <div className="usermenu" ref={wrap}>
      <button ref={trigger} className="btn" aria-label={`Benutzermenü ${username}${requests ? ', neue Anfrage' : ''}${budget ? ', Hinweis zu den KI-Kosten' : ''}`} aria-expanded={open} onClick={() => setOpen(!open)}>
        {own ? <MenuBild /> : <User size={18} />} <span className="usermenu-name">{username}</span>{requests > 0 && <span className="badge-dot" aria-hidden="true">{requests}</span>}{budget && <TriangleAlert className="costs-dot" size={16} aria-hidden="true" />} <ChevronDown size={15} />
      </button>
      {open && (
        <div className="usermenu-list">
          {!me.care && <button onClick={() => { setOpen(false); setProfile(true); }}><UserRound size={16} /> {own ? 'Profil' : `Profil von ${me.records.find((r) => r.id === me.person).name}`}</button>}
          <button onClick={() => { setOpen(false); setFamily(true); }}><HeartHandshake size={16} /> Familie{requests > 0 && <span className="badge-dot">{requests}</span>}</button>
          <button aria-expanded={sicherheit} onClick={() => setSicherheit(!sicherheit)}><KeyRound size={16} /> Sicherheit<ChevronDown size={15} /></button>
          {sicherheit && (
            <div className="usermenu-sub">
              <button onClick={() => { setOpen(false); setPwOpen(true); }}><KeyRound size={16} /> Passwort ändern</button>
              <button onClick={() => { setOpen(false); setPasskeys(true); }}><Fingerprint size={16} /> Passkeys</button>
              {!me.care && <button onClick={() => { setOpen(false); setMailOpen(true); }}><Mail size={16} /> Wiederherstellungs-E-Mail</button>}
            </div>
          )}
          <button onClick={() => { setOpen(false); setKontoOpen(true); }}><Shield size={16} /> Konto und Daten</button>
          {!me.care && <button onClick={() => { setOpen(false); setPage('apple'); }}><Watch size={16} /> Apple Health</button>}
          {admin && !me.care && <button onClick={() => { setOpen(false); setPage('system'); }}><Activity size={16} /> Systemzustand</button>}
          {admin && !me.care && <button onClick={() => { setOpen(false); setAccounts(true); }}><ShieldCheck size={16} /> Verwaltung</button>}
          {!me.care && (
            <>
              <button aria-expanded={ki} onClick={() => setKi(!ki)}><Sparkles size={16} /> KI{budget && <TriangleAlert className="costs-dot" size={16} role="img" aria-label={budget === 'full' ? 'Monatsgrenze erreicht' : 'Monatsgrenze bald erreicht'} />}<ChevronDown size={15} /></button>
              {ki && (
                <div className="usermenu-sub">
                  <button onClick={() => { setOpen(false); setCosts(true); }}><Coins size={16} /> {admin ? 'Kosten' : 'Verbrauch'}</button>
                  {admin && <button onClick={() => { setOpen(false); setSettings(true); }}><Settings size={16} /> Einstellungen</button>}
                </div>
              )}
            </>
          )}
          <button aria-expanded={infoOpen} onClick={() => setInfoOpen(!infoOpen)}><Info size={16} /> Info<ChevronDown size={15} /></button>
          {infoOpen && (
            <div className="usermenu-sub">
              {!me.care && <button onClick={() => { setOpen(false); setVersion(true); }}><Info size={16} /> {info?.build ? `Build ${info.build}` : `Version ${info?.version}`}</button>}
              {!me.care && <button onClick={() => { setOpen(false); setFormulas(true); }}><Calculator size={16} /> Formeln</button>}
              <button onClick={() => { setOpen(false); setPrivacy(true); }}><Shield size={16} /> Datenschutz</button>
              <button onClick={() => { setOpen(false); setNotice(true); }}><ScrollText size={16} /> Nutzungshinweis</button>
            </div>
          )}
          <div className="usermenu-sep" role="separator" />
          <button onClick={onLogout}><LogOut size={16} /> Abmelden</button>
        </div>
      )}
      {page && React.createElement({ apple: AppleVerbindung, system: SystemSeite }[page], { onClose: () => { setPage(''); trigger.current?.focus(); } })}
      {profile && <Sheet label="Profil" onClose={() => { setProfile(false); trigger.current?.focus(); }}><Profil onSaved={onProfile} /></Sheet>}
      {formulas && <Formeln onClose={() => { setFormulas(false); trigger.current?.focus(); }} />}
      {privacy && <Datenschutz admin={admin} onClose={() => { setPrivacy(false); trigger.current?.focus(); }} />}
      {notice && <Nutzungshinweis onClose={() => { setNotice(false); trigger.current?.focus(); }} />}
      {pwOpen && <PasswordDialog username={username} onClose={closePassword} />}
      {mailOpen && <RecoveryMail onClose={() => { setMailOpen(false); trigger.current?.focus(); }} />}
      {kontoOpen && <Sheet label="Konto und Daten" onClose={() => { setKontoOpen(false); trigger.current?.focus(); }}><KontoDaten me={me} onClose={() => setKontoOpen(false)} onLogout={onLogout} /></Sheet>}
      {version && <Version info={info} onClose={() => { setVersion(false); trigger.current?.focus(); }} />}
      {passkeys && <Passkeys username={username} onClose={() => { setPasskeys(false); trigger.current?.focus(); }} />}
      {family && <Familie me={me} onChange={onFamily} onClose={() => { setFamily(false); trigger.current?.focus(); }} />}
      {accounts && <Verwaltung me={me} onCosts={() => setCosts(true)} onClose={() => { setAccounts(false); trigger.current?.focus(); }} />}
      {costs && React.createElement(admin ? KiKosten : KiVerbrauch, { onClose: () => { setCosts(false); trigger.current?.focus(); } })}
      {settings && <Einstellungen onClose={() => { setSettings(false); trigger.current?.focus(); }} />}
    </div>
  );
}

function RecoveryMail({ onClose }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const [busy, setBusy] = useState(false);
  const dialog = useRef(null);
  useEffect(() => {
    dialog.current.showModal();
    api('/api/password/email').then((r) => setEmail(r.email || '')).catch((e) => setError(e.message));
  }, []);

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setDone('');
    try {
      const r = await api('/api/password/email', { method: 'PUT', body: JSON.stringify({ email, password }) });
      setEmail(r.email || '');
      setPassword('');
      setDone(r.email ? 'Gespeichert. Damit kannst du das Passwort später per Code zurücksetzen.' : 'Die E-Mail ist entfernt.');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog className="card pw-dialog" ref={dialog} onClose={onClose} aria-labelledby="mail-title">
      <h1 id="mail-title">Wiederherstellungs-E-Mail</h1>
      <p className="muted">Wenn du das Passwort vergisst, kommt ein Code an diese Adresse. Dafür muss das erste Konto den Versand über Gmail erlauben.</p>
      <form onSubmit={save}>
        <label className="field"><span>E-Mail</span>
          <input className="input" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label className="field"><span>Dein Passwort zur Bestätigung</span>
          <input className="input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required /></label>
        {error && <div className="alert" role="alert">{error}</div>}
        {done && <p role="status">{done}</p>}
        <div className="row">
          <button className="btn primary" disabled={busy}>Speichern</button>
          <button className="btn" type="button" onClick={() => dialog.current.close()}>Schliessen</button>
        </div>
      </form>
    </dialog>
  );
}

function PasswordDialog({ username, onClose }) {
  const [f, setF] = useState({ current: '', next: '', repeat: '' });
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const dialog = useRef(null);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  useEffect(() => { dialog.current.showModal(); }, []);

  async function save(e) {
    e.preventDefault();
    if (f.next !== f.repeat) return setError('Die beiden neuen Passwörter sind verschieden.');
    setBusy(true);
    setError('');
    try {
      await post('/api/password', { current: f.current, next: f.next });
      setDone(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog className="card pw-dialog" ref={dialog} onClose={onClose} aria-labelledby="pw-title">
      <h1 id="pw-title">Passwort ändern</h1>
      {done ? (
        <>
          <p role="status">Passwort geändert. Andere Geräte sind abgemeldet.</p>
          <button className="btn primary" autoFocus onClick={() => dialog.current.close()}>Fertig</button>
        </>
      ) : (
        <form onSubmit={save}>
          <input type="text" autoComplete="username" value={username} readOnly hidden />
          <label className="field"><span>Bisheriges Passwort</span>
            <input className="input" type="password" autoComplete="current-password" value={f.current} onChange={set('current')} required /></label>
          <label className="field"><span>Neues Passwort, mindestens 10 Zeichen</span>
            <input className="input" type="password" autoComplete="new-password" minLength={10} value={f.next} onChange={set('next')} required /></label>
          <label className="field"><span>Neues Passwort wiederholen</span>
            <input className="input" type="password" autoComplete="new-password" value={f.repeat} onChange={set('repeat')} required /></label>
          {error && <div className="alert" role="alert">{error}</div>}
          <div className="row">
            <button className="btn primary" disabled={busy}>Speichern</button>
            <button className="btn" type="button" onClick={() => dialog.current.close()}>Abbrechen</button>
          </div>
        </form>
      )}
    </dialog>
  );
}
